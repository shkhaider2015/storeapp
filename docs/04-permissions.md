# 04 · Permissions

## Model

- **Permission-based RBAC**: a role is a set of permission codes; a staff user can hold
  several roles; effective permissions = union.
- Permission codes are constants in `packages/shared` (seeded into `permissions`). The API
  guards every admin endpoint with `@RequirePermissions('orders.confirm')`; the web uses the
  same codes to show menus, pages and buttons. **Hiding UI is never the only control.**
- **SUPER_ADMIN** holds every permission (including future ones) and is the only role
  that can manage staff, roles, store settings and audit logs. The SUPER_ADMIN role
  cannot be edited or deleted, and the last active SUPER_ADMIN cannot be deactivated.
- System roles (ADMIN, PICKER, VERIFIER, PACKER) are seeded with the defaults below.
  SUPER_ADMIN may edit them or create custom roles, but permissions in the
  **SUPER_ADMIN-only** group can never be granted to another role.
- Permission or role changes bump the user's `perms_version` → effective immediately.
- Customers have no permission codes: customer endpoints check **ownership** (the order,
  address, return belongs to the logged-in customer) or a valid public tracking token.

### Built in Phase 3

- Codes, groups and the default matrix: `packages/shared/src/permissions`
  (`Permission`, `PERMISSION_DEFINITIONS`, `SYSTEM_ROLE_DEFINITIONS`). The seed inserts
  them; SUPER_ADMIN has no `role_permissions` rows and gets every code from
  `effectivePermissions()`.
- Guard decorators (`core/auth/auth.decorators.ts`): `@RequirePermissions(...)` (all
  of), `@RequireAnyPermission(...)` (any of, used where an area serves several roles, e.g.
  `GET /admin/settings`), `@StaffOnly()` (any signed-in staff), `@Public()`. A route under
  `/admin` **without** one of the staff policies is refused with 403 (fail closed), and an
  e2e test checks that every admin operation in the OpenAPI document carries an
  `x-permissions` extension.
- Access is checked per request against a Redis snapshot (`staff:access:{id}`: status,
  `perms_version`, roles, permissions; 5-minute TTL, set only if newer). The access token's
  `pv` must equal the snapshot's `permsVersion` and the session must still exist.
- `perms_version` is bumped when a user is deactivated, their roles change, they change or
  reset their password, or a role they hold has its permissions edited. Holders of an
  edited role keep their session: their next request answers 401 `SESSION_EXPIRED`, the
  web refreshes, and the new token carries the new permissions. Deactivation and role
  changes also revoke every session.
- Operational settings are split per field (`OPERATIONAL_SETTING_PERMISSIONS`): shipping
  fields need `shipping.manage`, COD fields `cod.rules`, return window, low-stock default
  and SLA minutes either. `GET /admin/settings` returns only the fields the caller may
  edit; sending a field outside them is 403 with the field names in `details`.

## Separation of duties (enforced in services)

| Rule | Enforcement |
|---|---|
| The same user cannot pick and verify the same order | Claiming a VERIFY task fails with `SOD_PICKER_CANNOT_VERIFY` if the user completed any PICK task (any round) for the order. ADMIN assignment is checked the same way. |
| A user cannot change their own roles or deactivate themselves | `staff.manage` endpoints reject self-targeted role changes and deactivation with `SELF_ACTION_FORBIDDEN` (built in Phase 3) |
| A refund cannot be completed by the same user who created it **when above a threshold** | Optional, **off** (decided Q13) |

## Permission catalogue and default matrix

✓ = granted by default · — = not granted · **SA** = SUPER_ADMIN only (cannot be granted to other roles)

### Dashboard and reports
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `dashboard.view` | Orders by status, revenue, low stock, stuck orders, failed deliveries, pending returns | ✓ | — | — | — |
| `reports.view` | Sales/COD/returns reports, CSV export | ✓ | — | — | — |

### Catalog and inventory
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `catalog.view` | View categories, attributes, products | ✓ | — | — | — |
| `catalog.manage` | Create/edit/delete categories, attributes, values, products, variants, images; publish | ✓ | — | — | — |
| `catalog.import_export` | Bulk CSV import/export | ✓ | — | — | — |
| `inventory.view` | Stock levels, movement history | ✓ | ✓ (read-only stock lookup) | — | — |
| `inventory.adjust` | Manual adjustments / write-offs with reason | ✓ | — | — | — |

### Orders
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `orders.view` | Order list and full detail (customer PII) | ✓ | — | — | — |
| `orders.confirm` | Confirm and select courier | ✓ | — | — | — |
| `orders.confirm_flagged` | Confirm orders flagged by risk rules | ✓ | — | — | — |
| `orders.edit` | Edit contact, address, items, shipping fee | ✓ | — | — | — |
| `orders.edit_discount` | Change/remove discounts on an order | ✓ | — | — | — |
| `orders.cancel` | Cancel before handover | ✓ | — | — | — |
| `orders.hold` | Put on hold / resolve fulfillment issues | ✓ | — | — | — |
| `orders.assign_tasks` | Assign/release fulfillment tasks | ✓ | — | — | — |

### Fulfillment (queue-scoped; task views show items, not customer PII)
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `fulfillment.pick` | Picking queue, claim, tick items, report issues | ✓ | ✓ | — | — |
| `fulfillment.verify` | Verification queue, claim, verify/mismatch | ✓ | — | ✓ | — |
| `fulfillment.pack` | Packing queue, package details, booking, print label/invoice/slip, mark ready | ✓ | — | — | ✓ |
| `fulfillment.handover` | Create pickup manifests, scan parcels, hand over | ✓ | — | — | ✓ |

### Shipping and couriers
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `shipments.view` | Shipments, tracking, failed bookings, failed deliveries | ✓ | — | — | ✓ (own packing) |
| `shipments.manage` | Retry/cancel/rebook bookings, change courier before booking | ✓ | — | — | — |
| `shipments.delivery_decisions` | Re-attempt / RTO / re-dispatch | ✓ | — | — | — |
| `shipping.manage` | Shipping zones, city fees, free-shipping threshold | ✓ | — | — | — |
| `couriers.coverage` | Courier city overrides (allow/block), trigger city sync | ✓ | — | — | — |
| `couriers.config` | Courier activation, status-code mappings, tracking URL templates | **SA** | — | — | — |

### Payments, COD, risk
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `payments.view` | Payment attempts, transaction logs (redacted) | ✓ | — | — | — |
| `payments.cod_override` | Manually set COD collected/settled with reference | ✓ | — | — | — |
| `cod.reconcile` | Courier settlements, reconciliation report | ✓ | — | — | — |
| `cod.rules` | COD enabled, COD fee, max COD value | ✓ | — | — | — |
| `risk.manage` | Block/flag phone numbers, view risk history | ✓ | — | — | — |

### Returns and refunds
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `returns.view` | Return requests list/detail | ✓ | — | — | — |
| `returns.manage` | Approve/reject, book reverse pickup, create returns on behalf of customers | ✓ | — | — | — |
| `returns.receive` | Receive and inspect returned goods (restock/write-off) | ✓ | — | — | — |
| `refunds.manage` | Create refunds, trigger gateway refunds, complete manual refunds | ✓ | — | — | — |

### Marketing and content
| Permission | Description | ADMIN | PICKER | VERIFIER | PACKER |
|---|---|---|---|---|---|
| `coupons.manage` | Coupons CRUD, redemptions | ✓ | — | — | — |
| `content.manage` | Content pages, banners | ✓ | — | — | — |
| `customers.view` | Customer list/detail, their orders | ✓ | — | — | — |
| `customers.manage` | Suspend/reactivate customers | ✓ | — | — | — |

### SUPER_ADMIN only (default, can change for the settings split)
| Permission | Description |
|---|---|
| `staff.manage` | Create, edit, deactivate staff; assign roles |
| `roles.manage` | Create/edit custom roles |
| `settings.store` | Brand, logo, theme colors, currency, contact info, order number format, payment window, analytics IDs |
| `templates.manage` | SMS/WhatsApp/email templates (en/ur) |
| `integrations.view` | Integration status (configured / not configured, last error) — credentials themselves live in env and are never shown |
| `audit.view` | Audit log viewer with diff |
| `audit.export` | Audit log CSV export |
| `system.view` | Queue health, failed jobs, retry failed jobs |

> Shipping fees (`shipping.manage`) and COD rules (`cod.rules`) are operational and
> granted to ADMIN by default; brand, theme, templates, analytics IDs and integrations stay
> SUPER_ADMIN only. This split is a **(default, can change)** item in
> [09](09-risks-and-decisions.md#2-defaults-to-confirm-items-marked-default-can-change-in-the-brief).

## Admin menu → permission

| Menu | Requires any of |
|---|---|
| Dashboard | `dashboard.view` |
| Orders | `orders.view` |
| Picking / Verification / Packing queues | `fulfillment.pick` / `fulfillment.verify` / `fulfillment.pack` |
| Handover | `fulfillment.handover` |
| Shipments | `shipments.view` |
| Returns | `returns.view`, `returns.receive` |
| Refunds | `refunds.manage` |
| COD reconciliation | `cod.reconcile` |
| COD risk | `risk.manage` |
| Catalog (Products, Categories, Attributes) | `catalog.view` |
| Inventory | `inventory.view` |
| Coupons | `coupons.manage` |
| Shipping | `shipping.manage`, `couriers.coverage` |
| Content | `content.manage` |
| Customers | `customers.view` |
| Settings › Operational | `cod.rules`, `shipping.manage` |
| Settings › Store, Theme, Templates, Integrations | SA |
| Staff & Roles, Audit logs, System | SA |

"Warehouse" is one menu entry; the stages are tabs on it. Whoever works in the warehouse and
has no `orders.view` lands on their first queue after signing in; the layout shows only the
menus they can use. A PACKER may print the papers only of orders they pack or packed, and sees
only shipments they booked or whose order they are packing.

## Customer / public access

| Area | Rule |
|---|---|
| Catalog, content, search | Public |
| Cart | Guest (cookie) or customer |
| Checkout | Guest or customer; every order requires a phone OTP token (or a logged-in verified phone) |
| Order page after checkout | Customer owner, or guest with order access cookie set at checkout (expires 30 days) **[ASSUMPTION]** |
| Public tracking `/track/[token]` | Token holder; masked data only |
| Tracking lookup (order number + phone) | Public, rate-limited (5/min/IP, 20/day per order number) |
| Account, addresses, returns | Logged-in owner; guests start returns via order number + phone OTP |
