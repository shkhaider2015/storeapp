# storeapp

A reusable single-store e-commerce platform (one deployment = one brand) with ONLINE and
Cash-on-Delivery payments, English + Urdu (RTL), warehouse fulfillment, couriers and returns.

- Design documents: [docs/README.md](docs/README.md)
- Rules for contributors and Claude Code: [CLAUDE.md](CLAUDE.md)
- Build plan and current phase: [docs/08-implementation-plan.md](docs/08-implementation-plan.md)

## Getting started

Requirements: Node.js 24.15+, Docker, and pnpm (`corepack enable pnpm`).

```sh
cp .env.example .env                    # local service ports and passwords
cp apps/api/.env.example apps/api/.env  # API and worker settings
cp apps/web/.env.example apps/web/.env.local  # web settings (same INTERNAL_API_SECRET)
pnpm install
pnpm services:up                        # Postgres, Redis, SeaweedFS (S3), Mailpit
pnpm db:migrate
pnpm db:seed                            # default store settings (safe to rerun)
pnpm db:seed:demo                       # optional: clothing and perfume demo catalogs
pnpm dev                                # web, API and worker
```

| What          | URL                                                                         |
| ------------- | --------------------------------------------------------------------------- |
| Web           | http://localhost:3000                                                       |
| API           | http://localhost:3001/api/v1 (Swagger UI at http://localhost:3001/api/docs) |
| Worker        | http://localhost:3002/health/ready (queues at http://localhost:3002/queues) |
| Mailpit inbox | http://localhost:8025                                                       |

If a port is already used by a local Postgres or Redis, change it in `.env` and the
matching `DB_PORT` / `REDIS_URL` in `apps/api/.env`.

## Repository layout

| Path              | What                                                       |
| ----------------- | ---------------------------------------------------------- |
| `apps/api`        | NestJS API (and, from Phase 1, the BullMQ worker)          |
| `apps/web`        | Next.js storefront and admin                               |
| `packages/shared` | Framework-free shared constants, enums and helpers         |
| `packages/config` | Shared ESLint, Prettier, stylelint and TypeScript settings |
| `docker`          | Docker Compose for local services                          |

## Checks

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`,
`pnpm format:check`. CI runs these, plus a migration check, on every pull request. Commit messages follow Conventional Commits (checked by a hook).
