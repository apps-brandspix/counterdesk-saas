# ServiceCard by BrandsPix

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

## How to add a page
1. Add the backend endpoint to `packages/contracts/openapi.yaml` and run `pnpm openapi:generate`.
2. Create a folder `src/app/<feature>/page.tsx` in `apps/tenant` or `apps/master` (plus feature components/hooks in the same folder).
3. Add the route to `src/lib/role-routing.ts` (or `master-routing.ts`) and `src/components/workspaces/workspace-nav.ts` (or `master-nav.ts`), gated by `canTenant` / `canPlatform`.
4. Call the API using the shared client (`authedFetch` from `auth-context.tsx` / `master-auth-context.tsx`) and reuse `@counterdesk/ui` primitives.
5. Wrap the page in `<AppShell title="...">` (or `<MasterShell title="...">`) so navigation and live SSE invalidation work automatically.
6. Run `pnpm typecheck && pnpm lint && pnpm test`.

## CI/CD & Production Deployments (`.github/workflows/ci-cd.yml`)
Pull requests run full monorepo CI (including an ephemeral MongoDB 7 replica set for API tests). Pushes to `main` (or manual `workflow_dispatch`) run CI first, deploy changed targets to Render & Vercel, verify live health + commit SHA + CORS preflight, and publish a report to GitHub Step Summary, GitHub Deployments, and a Commit Comment (triggering native GitHub notifications).

Required GitHub Actions Secrets for deployments:
- `RENDER_API_KEY` and `RENDER_SERVICE_ID` (or `RENDER_DEPLOY_HOOK_URL`)
- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_TENANT_PROJECT_ID`, and `VERCEL_MASTER_PROJECT_ID`
- Optional: `GMAIL_APP_PASSWORD` (to also send HTML email reports to `apps.brandspix@gmail.com` via Gmail SMTP) and `TEST_MONGODB_URI`

Note: Disable **Auto-Deploy** on Render (`counterdesk-saas`) so GitHub Actions gates deploys behind CI; both Vercel projects disable auto-builds via `apps/*/vercel.json` (`git.deploymentEnabled: false`).
