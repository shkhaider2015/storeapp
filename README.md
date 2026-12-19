# storeapp

A reusable single-store e-commerce platform (one deployment = one brand) with ONLINE and
Cash-on-Delivery payments, English + Urdu (RTL), warehouse fulfillment, couriers and returns.

- Design documents: [docs/README.md](docs/README.md)
- Rules for contributors and Claude Code: [CLAUDE.md](CLAUDE.md)
- Build plan and current phase: [docs/08-implementation-plan.md](docs/08-implementation-plan.md)

## Getting started

Requirements: Node.js 24.15+, Docker, and pnpm (`corepack enable pnpm`).

```sh
cp .env.example .env        # local service ports and passwords
pnpm install
pnpm services:up            # Postgres, Redis, SeaweedFS (S3), Mailpit
pnpm dev                    # web: http://localhost:3000 · API: http://localhost:3001/api/v1
```

If a port in `.env` is already used by a local Postgres or Redis, change it there.
Mailpit's inbox is at http://localhost:8025.

## Repository layout

| Path              | What                                                       |
| ----------------- | ---------------------------------------------------------- |
| `apps/api`        | NestJS API (and, from Phase 1, the BullMQ worker)          |
| `apps/web`        | Next.js storefront and admin                               |
| `packages/shared` | Framework-free shared constants, enums and helpers         |
| `packages/config` | Shared ESLint, Prettier, stylelint and TypeScript settings |
| `docker`          | Docker Compose for local services                          |

## Checks

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`. CI runs the
same on every pull request. Commit messages follow Conventional Commits (checked by a hook).
