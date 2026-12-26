# Backend conventions (apps/api)

Design background: [01-architecture.md](../01-architecture.md), [05-api.md](../05-api.md),
[03-state-machines.md](../03-state-machines.md), [04-permissions.md](../04-permissions.md).

## Processes

- `main.ts` starts the HTTP API; `worker.ts` starts BullMQ processors and repeatable
  jobs. Both come from the same image.
- The HTTP process never does slow or external work inline (images, PDFs, SMS, email,
  courier polling). It enqueues a job and returns.

## Module layout

Each domain module under `src/modules/<domain>/` has:

```
<domain>.module.ts
controllers/      store-*.controller.ts | account-*.controller.ts | admin-*.controller.ts
services/         business logic; *.spec.ts next to each service
entities/
dto/              request/response DTOs (class-validator + @nestjs/swagger)
processors/       BullMQ processors
events/           domain event classes
```

- Cross-cutting code (config, database, redis, logger, cls, sentry, filters,
  interceptors, guards, decorators, idempotency, rate limiting, pagination, state machine)
  lives in `src/core/`.
- Modules talk through exported services and domain events (`EventEmitter2` in-process;
  BullMQ when the work must survive a restart). Never reach into another module's
  repositories.

## Routes and auth

- Base path `/api/v1`. Groups: `/store/*` (public), `/account/*` (customer token),
  `/admin/*` (staff token), `/webhooks/*`, `/health`.
- Staff and customer tokens have different audiences; a guard rejects the wrong one.
- Every admin handler has `@RequirePermissions(Permission.X, …)` (all of) or
  `@RequireAnyPermission(…)` (any of) with codes from `packages/shared` (`Permission`).
  `@StaffOnly()` is for staff routes that need no permission (e.g. `/auth/staff/me`).
  The global `AuthGuard` refuses an `/admin` route with no staff policy (fail closed), and an e2e test fails if an admin operation lacks `x-permissions` in Swagger.
- Customer routes carry `@CustomerOnly()` (put it on the controller: the guard treats a route
  without a policy outside `/admin` as public); `@CustomerOrGuest()` and `@OptionalCustomer()` are
  for routes guests may use too (`{ expired: 'refuse' }` where a guest would see other data
  than the customer, like the cart). Read the customer with `@CurrentCustomer()` and put their id
  in every query: somebody else's record is a 404.
- Read the signed-in staff member with `@CurrentStaff()`; never trust ids from the body
  for "who is acting". The guard also sets the cls actor for auditing.
- Routes a user with a temporary password may call carry `@AllowPasswordChangeRequired()`.
- Sign-in, password, link and coupon code endpoints carry `@AuthRateLimit()` (the stricter
  `auth` throttler): whatever takes something that can be guessed.
- Tokens travel in httpOnly cookies. Mutating requests require the `X-CSRF-Token` header.
- Keep HTTP controllers out of modules the worker imports: split a service module
  (`StaffModule`, `SettingsModule`, `EmailModule`) from its HTTP module (`StaffAdminModule`,
  `SettingsHttpModule`) or worker module (`EmailWorkerModule`).

## Controllers and DTOs

- Controllers are thin: parse, call one service method, return. No business logic.
- Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, `transform`.
- DTO limits and regexes import from `packages/shared` (`limits.ts`, `regex.ts`). Use the
  field decorators of `core/http/fields.ts` (`TextField`, `EmailField`, `PkMobileField`,
  `NewPasswordField`, `IntField` for paisa and counts, `IdListField`, …): validation, normalization and Swagger in one.
- Whatever makes us text or email somebody goes through `ContactLimiter` first, before the
  account is looked up, and answers the same whether or not there is one.
- Every controller has `@ApiTags`; every DTO property has `@ApiProperty`; each endpoint
  declares its auth scheme and error responses through the shared decorator.
- Responses go through the envelope interceptor: `{ data, meta? }`. Return a
  `Paginated` for lists. Lists use `page`/`pageSize`; large append-only tables (audit,
  movements) use cursor pagination.
- Document with `@ApiEnvelopeResponse(Dto)` and `@ApiErrorResponses(400, 404, …)` from
  `core/swagger`.
- Routes that create things a double-click must not duplicate use `@Idempotent()`.
- The default rate limit applies to every route; stricter routes use `@Throttle()`;
  health checks use `@SkipThrottle()`. Reads by our web server (`INTERNAL_API_SECRET`) are
  exempt from the default limit.

## Errors

- Throw `DomainError` (from `core/http`) carrying an `ErrorCode` from `packages/shared`. The global
  exception filter maps them to `{ error: { code, message, details, requestId } }`.
- Unique violations map to 409, stale `version` to `409 VERSION_CONFLICT`, unknown errors
  to 500 and Sentry.
- Never put PII or secrets in error messages.

## State changes

- Status changes go only through `StateMachineService.transition(tx, …)`: it checks the
  transition table and allowed actor, updates the row only if its status (and optional
  `expectedVersion`) are unchanged, writes `status_history`, and queues a
  `StatusChangedEvent` (`status.changed.<machine>`). Check business guards (permissions,
  serviceability, separation of duties) in the calling service first.
- Wrap the work in `TransactionService.run(async (tx) => …)`. Events queued with
  `tx.publishAfterCommit()` are emitted only after the commit; a rollback publishes
  nothing. Listeners that call external systems enqueue a BullMQ job.
- Anything that changes what customers see in the catalog publishes `ProductChangedEvent` or
  `CatalogStructureChangedEvent` (`modules/catalog/events`) and re-indexes through
  `SearchService` in the same transaction; `CatalogCacheListener` then refreshes the caches.

## Transactions and concurrency

- Multi-row business operations (place order, edit order, cancel, restock) run in one
  transaction using a `QueryRunner`/`EntityManager` passed down explicitly.
- Mutable aggregates carry `version`; admin edits send it and get 409 when stale. Use
  `versionConflict()`, `takenField()` and `assignDefined()` from `core/http/edit-rules.ts`.
- Totals, discounts and fees come only from `PricingService.quote()`; the rules are pure
  functions in `pricing-engine.ts`. A new rule gets a row in the tables of its spec.
- Stock changes only through `InventoryService` (conditional update + movement row).
- **Lock order** for everything that touches an order, so that two operations can't block each
  other: order row → its shipment and fulfillment task → its payments → coupon → variants by id → products → order number counter →
  phone risk profile. Lock the order first (`FOR UPDATE`) and read its state after that.
- Never call a payment gateway or another external system inside a transaction: ask first,
  then open the transaction, lock, and check again whether the answer still fits.
- An order is moved, paid and cancelled only through the services in `modules/orders/services`
  (`OrderStatusService`, `OrderPaymentsService`, `OrderCancellationService`). They keep stock,
  coupon, payments and counters in step. Staff change an order only through `OrderEditService`
  (the rules of docs/11 §6 come from `orderEditRule()` in `packages/shared`) and confirm, hold or
  annotate it through `AdminOrderActionsService`.
- Warehouse tasks change only through `FulfillmentFlowService`, bookings only through
  `ShipmentsService`, `CourierBookingService` and, for a booked order that changes,
  `BookingChangesService.withCourier()`: it asks the courier, then runs your transaction.
- Couriers are asked through `CouriersService` (`options`, `assertServiceable`) and
  `CourierBookingService`, never a provider directly; whether one serves a city is `serviceability()` from `packages/shared`.
- `ContactLimiter` guards the messages anyone can trigger (codes, links). A message only staff
  can ask for has its own, narrower limit (resending the tracking link: once a minute per order),
  so it never uses up a customer's codes.

## Auditing

- Entity changes are audited by the TypeORM subscriber (`core/audit`) for entities marked
  `@Audited({ entityType })`, in the same transaction, with before/after snapshots and a
  diff (`<entityType>.create|update|delete|soft_delete`). Change audited entities with
  `manager.save()` / `remove()` / `softRemove()`: `update()`, `delete()` and query-builder
  writes bypass subscribers and are not audited.
- Important actions that are not plain entity changes (login, booking, refund, export) use
  `@Audit('action', { entityType, entityIdParam })` on the handler; it records only on
  success. Failed attempts that must be audited (`auth.login_failed`) and raw-SQL changes
  call `AuditService.record(entry, tx.manager)`. Status changes are audited by
  `StateMachineService` (`<entity>.status_change`). Never insert into `audit_logs` directly.
- The actor, IP, user agent and request ID come from the request context
  (`core/context/request-context.ts`): GUEST until auth sets it. Queue jobs and scheduled
  tasks run inside `runWithActor(cls, { type: 'JOB' }, …)`.
- The redaction key list lives in `packages/shared/audit`; add new sensitive field names
  there.

## Queues and jobs

- One queue per concern; the list is in docs/05 ("Background queues").
- Jobs are idempotent (safe to run twice) and carry IDs, not full payloads.
- Retries with exponential backoff; failed jobs alert through Sentry.
- Repeatable jobs set `tz: 'Asia/Karachi'`.

## Configuration

- Env vars are validated at boot; the app refuses to start on invalid config.
- Every new variable goes into `apps/api/.env.example` with a comment.
- Store-level business settings are read from the cached `store_settings` via
  `SettingsService`, never from env vars.

## Logging

- `nestjs-pino` JSON logs with request ID (from `nestjs-cls`) and user ID, never PII.
- Do not `console.log`.
