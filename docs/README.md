# Storeapp — design documents

A reusable, single-store e-commerce platform (one deployment = one brand) selling any
product type configured from the admin panel, with ONLINE and Cash-on-Delivery payments,
English + Urdu (RTL), a warehouse fulfillment workflow, courier integrations and full
returns.

> **Status: approved on 2026-12-19.** All questions, defaults and decisions in
> [09-risks-and-decisions.md](09-risks-and-decisions.md) were accepted with the
> recommended options. Working rules for implementation are in the repo-root
> [CLAUDE.md](../CLAUDE.md) and [docs/conventions/](conventions/).

## Documents

| # | Document | What's in it |
|---|---|---|
| 01 | [Architecture](01-architecture.md) | System overview, monorepo, tech choices, API conventions, auth, caching, search, timezone, security, deployment |
| 02 | [Data model](02-data-model.md) | ERD and every table with key columns, constraints and indexes; audit log design; seed data |
| 03 | [State machines](03-state-machines.md) | Order, payment, payment attempt, fulfillment task, shipment and return machines (ONLINE vs COD) |
| 04 | [Permissions](04-permissions.md) | RBAC model, permission catalogue, default role matrix, separation of duties, admin menu mapping |
| 05 | [API](05-api.md) | NestJS modules, all endpoints by area, webhooks, background queues |
| 06 | [Folder structure](06-folder-structure.md) | `apps/api`, `apps/web`, `packages/shared`, e2e |
| 07 | [Integrations](07-integrations.md) | Payment gateway, couriers, SMS/WhatsApp, email, images, analytics, Sentry, storage |
| 08 | [Implementation plan](08-implementation-plan.md) | 23 phases in 5 milestones + vendor-blocked phases L1–L3 |
| 09 | [Risks and decisions](09-risks-and-decisions.md) | Clarifying questions, defaults to confirm, assumptions, decisions, vendor questions, risks |
| 10 | [Theme, i18n and UI](10-theme-i18n-ui.md) | Palette with WCAG checks, dark theme, typography, Claymorphism, SCSS, SSR theming, i18n/RTL |
| 11 | [Business workflows](11-workflows.md) | Checkout, stock reservation, COD risk, confirmation, fulfillment issues, order editing, re-delivery, returns and refunds, COD reconciliation, accounts and privacy |

## Summary of key design choices

- **Modular monolith**: NestJS API and a BullMQ worker from the same codebase; Next.js App
  Router web app containing both the storefront and the protected admin.
- **Single store, no tenant IDs**: all brand/operational configuration lives in one
  `store_settings` record; credentials only in env vars.
- **Dynamic catalog**: hierarchical categories; typed attributes assigned to categories as
  VARIANT (creates SKUs) or SPECIFICATION; cartesian variant generation; storefront
  filters generated from attributes.
- **Stock**: PostgreSQL is the source of truth; conditional updates + an append-only
  movement ledger make overselling impossible; Redis tracks reservation expiry.
- **Separate state machines** for order, payment, fulfillment, shipment and return, all
  driven by shared transition tables and recorded in one `status_history` table.
- **Strategy interfaces with mocks** for payment, couriers, messaging and email, so
  everything is testable now and real vendors plug in later.
- **Security**: permission-guarded API, httpOnly cookie tokens with rotation, immediate
  revocation, append-only audit log enforced in the database, PII scrubbing everywhere.
- **UI**: Claymorphism for customer-facing pages only, plain Ant Design for admin; theme
  tokens → AntD tokens + CSS variables → SCSS; Poppins/Nunito + Urdu font; WCAG AA fixes
  for the brand palette.

## Conventions used in these docs

- **[ASSUMPTION]** — my choice where the brief was silent (listed in 09 §3).
- **[DECISION NEEDED]** — options that were open during review; all are now resolved in 09.
- "(default, can change)" items from the brief are listed in 09 §2.
