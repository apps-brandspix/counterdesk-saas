# Counter Desk SaaS

Multi-tenant SaaS for appointment-based businesses (mobile repair shops, clinics, beauty parlours, and other service shops).

## Workspace layout
- `apps/api`: NestJS REST API backed by MongoDB (`mongodb` official driver)
- `apps/tenant`: Tenant web app / PWA (Next.js, port `3001`)
- `apps/master`: Master admin dashboard (Next.js, port `3002`, separate origin)
- `packages/contracts`: OpenAPI 3 specification (`openapi.yaml`) and generated TypeScript types/client
- `packages/ui` & `packages/ui-tokens`: Shared UI components and design tokens
- `tests/e2e`: Playwright end-to-end tests

## Setup
1. Install dependencies:
   ```bash
   pnpm install
   ```
2. Configure environment variables in `.env` (see `.env.example` for placeholders; `MONGODB_URI` is required).

## Commands
- `pnpm dev` — Start `api` (`:4000`), `tenant` (`:3001`), and `master` (`:3002`) in watch mode
- `pnpm start` — Build (if needed) and start all three apps in production mode
- `pnpm build` — Build all packages and apps
- `pnpm typecheck` — Run TypeScript checks across the monorepo
- `pnpm lint` — Run ESLint across the monorepo
- `pnpm test` — Run unit/API tests
- `pnpm test:e2e` — Run Playwright end-to-end tests
- `pnpm openapi:generate` / `pnpm openapi:check` — Generate or verify contract types from `packages/contracts/openapi.yaml`
