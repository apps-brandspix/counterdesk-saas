# UI Progress Log

## Phase 1 (2026-12-13)
- **Fixed:**
  - `F-01`: Replaced `window.open(..., 'noopener,noreferrer')` with anchor click in `apps/tenant/src/components/ui/whatsapp-composer.tsx` so `/api/v1/messages/opened` is logged once per tap without false pop-up errors; added clipboard error fallback; hid unused "WhatsApp app preference" on web (`apps/tenant/src/app/shop/page.tsx`).
  - `F-02`: Ref-backed token storage, single-flight refresh promise, `storage` tab-sync listener, and 401/403-only token clearing in `apps/tenant/src/lib/auth-context.tsx` and `apps/master/src/lib/master-auth-context.tsx`. (Unit tested with expired token + 5 parallel 401s + startup network error; live dev 5s-token `[VERIFY]` still pending running API.)
  - `F-03`: Added string-based `parseMoneyToMinor` and `minorToInput` in `packages/contracts/src/domain.ts` (re-exported via `apps/tenant/src/lib/format.ts` and `apps/master/src/lib/admin-api.ts`); switched money inputs to `type="text" inputMode="decimal"` in bookings, cards, card detail, and master plans.
  - `F-09`: Added `ConfirmDialog` in `apps/tenant/src/components/ui/primitives.tsx` and `apps/master/src/components/confirm-dialog.tsx`; wired confirmations for card delete, shop clear sample data, team deactivate/role change, master suspend (required reason), master extend trial (editable days), and master billing refund (editable amount + required reason); added `.catch()` error handling in shop, master billing, and master settings.
- **Still open:** Phases 2–8 (`F-04`..`F-08`, `F-10`..`F-39`).
- **Needs Joshua:**
  - `F-01`: Confirm whether to keep "WhatsApp app preference" hidden on web or implement Android `intent://` links (logged in `docs/ui-questions.md`).
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` all passed (`@counterdesk/tenant`: 5 files / 12 tests; `@counterdesk/master`: 3 files / 4 tests; `@counterdesk/contracts`: 2 files / 9 tests; `@counterdesk/ui-tokens`: 1 file / 1 test).

## Phase 2 (2026-12-13)
- **Fixed:**
  - `F-04`: Stable `crypto.randomUUID()` idempotency keys in refs across retries for bookings, inline customers, cards, customers, and card status/visits/payments; reuses created inline customer ID on appointment retry.
  - `F-05`: Added `dayKeyInZone`, `timeKeyInZone`, `todayInZone`, `zonedLocalToIso`, `addDaysToDayKey` in `apps/tenant/src/lib/format.ts` using `Intl.DateTimeFormat` parts; removed silent `'Asia/Kolkata'` fallbacks in tenant pages.
  - `F-06`: Fixed Monday-start 7-day strip in `apps/tenant/src/app/bookings/page.tsx` with per-week caching, one-time customer/team lookups, cursor `"Load more"` pagination, and formatted `Sat, 13 Dec` header.
  - `F-07`: Added `getAppointmentWhatsAppAction` and `canMarkAppointmentDone` in `apps/tenant/src/lib/appointment-actions.ts`; updated Bookings and Today to show Confirm / Message / Say thanks (none for cancelled/no-show), Done only on/before today, and `"Message opened"` pill on Today ready cards.
  - `F-08`: Used `useSearchParams` + `useRouter` in `bookings/page.tsx` and `cards/page.tsx` (wrapped in `<Suspense>`) to open via `openCreateModal` after data load and strip `?new=1`.
  - `F-10`: Added 300ms search debounce, `AbortController` signal support in `apiRequest`/`masterRequest`, first-load-only skeleton (`hasLoaded`), and removed `customerId` self-dependency in `cards/page.tsx`.
  - `F-11`: Removed `"Customer UUID"` fallback in `cards/page.tsx`, hid `"New card"` when `!canTenant(role, 'customers.view')`, and added searchable `CustomerCombobox` (`apps/tenant/src/components/ui/customer-combobox.tsx`) in cards and bookings.
- **Needs Joshua:** `F-06` (weekly `/appointments/counts` endpoint), `F-07` (template for `confirmed` rows), `F-11` (practitioner customer lookup) logged in `docs/ui-questions.md`.
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed across all workspace packages.

## Phase 3 (2026-12-13)
- **Fixed:**
  - `F-17`: Added `escapeCsvCell` and `toCsv` in `packages/contracts/src/domain.ts` (formula-injection prefixing for `=`, `+`, `-`, `@`, tab, CR and RFC 4180 quote escaping) and wired into `apps/master/src/app/tenants/page.tsx`.
  - `F-18`: Isolated impersonation token and expiry in `sessionStorage` (`counterdesk_impersonation_token` / `counterdesk_impersonation_expires`) via `startImpersonation` / `exitImpersonation` in `apps/tenant/src/lib/auth-context.tsx`, preserving normal `localStorage` sessions.
  - `F-16 (CSP-only)`: Moved CSP from static `next.config.ts` headers into per-request `middleware.ts` in both `apps/tenant` and `apps/master` with cryptographic nonce in production (no `'unsafe-eval'`, no `'unsafe-inline'` in `script-src`).
- **Needs Joshua (not touched):** `F-15` (separate hostnames/origins), `F-12` (verified OTP signup token), `F-16` (HttpOnly refresh cookie), `F-19` (remove initial password fields) logged in `docs/ui-questions.md`.
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed across all frontend and shared packages.

## Phase 4 (2026-12-13)
- **Fixed (`F-35`, branch `fix/F-35-stack-lock`):**
  - Upgraded `next` & `@next/eslint-plugin-next` to `16.5.1`, `react` & `react-dom` to `19.3.1`, `@types/react` to `19.3.3`, `@types/react-dom` to `19.3.0`, and `tailwindcss` & `@tailwindcss/postcss` to `4.3.5` (exact versions, zero peer-dependency warnings, no `--force`).
  - Migrated Tailwind to v4 CSS-first (`@import 'tailwindcss'` + `@theme` in `globals.css`) and deleted `tailwind.config.ts` in both apps.
  - Added `.npmrc` (`save-exact=true`), `.nvmrc` (`22`), updated `engines` (`node >=22.0.0`, `pnpm 9.15.9`), and recorded all versions in `docs/ui-decisions.md`.
  - Verified no synchronous `params`/`searchParams` page props exist (`tsconfig.json` updated by `next typegen`).
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed after upgrade.

## Phase 5 (2026-12-13)
- **Fixed:**
  - `F-24`: Deleted unused `apps/master/src/components/master-overview-shell.tsx` dead scaffold.
  - `F-20`: Updated `packages/ui-tokens/src/tokens.css` radii (`14px`/`16px`/`22px`), shadows, and `--cd-font-display` (`Bricolage_Grotesque` loaded via `next/font/google` in both layouts).
  - `F-22`, `F-21`, `F-25`, `F-26`: Created shared `@counterdesk/ui` (`packages/ui`) with Radix-backed `ModalDialog`/`ConfirmDialog` (focus trap, scroll lock, `aria-labelledby`), 48px minimum touch targets, pill CTAs, `StatTile`, `UsageBar`, `Banner`, `Avatar`, `SegmentedProgress`, `SyncStatusLine`, and `/dev/components` gallery.
  - `F-27`: Added `TenantShellProvider` and `MasterShellProvider` in root layouts so sidebars, mobile bottom bar, banners, and impersonation timers stay mounted across route navigation.
  - `F-28`: Added nonce-aware inline theme init script in `<head>` of both layouts to prevent theme flash; defaulted master to `'system'`.
  - `F-23`: Upgraded master Overview (date range, Recharts chart, reason pills), Tenants (coloured status pills, dynamic plan & type filters), Tenant detail (`UsageBar`, null `Period ends` fallback), and Plans ("Price not set" when 0).
  - `F-36`: Installed `@tanstack/react-query`, `@radix-ui/react-dialog`, `react-hook-form`, `zod`, `@hookform/resolvers`, `i18next`, `react-i18next`, `recharts`, and `@tanstack/react-virtual` (exact versions in `docs/ui-decisions.md`).
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed.

## Phase 6 (2026-12-13)
- **Fixed:**
  - `F-29`: Stacked card detail money tiles (`grid-cols-1 sm:grid-cols-3`) and added `min-w-0` + `truncate` on `StatTile` value to prevent 360px overflow.
  - `F-30`: Added `i18next` + `react-i18next` with English resource file (`apps/tenant/src/locales/en.json`), replaced manual plural concatenation, added `formatNumber`/`formatDateTimeInZone`, replaced raw `.slice(0, 10)` dates in cards & billing, added human template names and clickable placeholder chips in `shop/page.tsx`.
  - `F-13`: Redesigned `apps/tenant/src/app/login/page.tsx` to C1 phone-first (`+91` prefix), 6-box numeric OTP with `one-time-code` autocomplete & paste, 24s resend countdown, email/password secondary links, and split desktop brand panel.
  - `F-14`: Added date-range inputs (`from`, `to`), typed cell formatters (`money`, `date`, `percent`, `count`), Recharts `BarChart`, and range-scoped CSV export in `apps/tenant/src/app/reports/page.tsx`.
- **Checks:** `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed.

## Phase 7 (2026-12-13)
- **Fixed:**
  - `F-31`: Added 192/512/maskable/180-apple PNG icons, updated `apps/tenant/public/manifest.webmanifest` (`id`, `start_url: "/app/today?source=pwa"`, `lang`, `categories`, shortcuts, separate icon purposes), and added apple icon + light/dark `theme-color` in `apps/tenant/src/app/layout.tsx`.
  - `F-32`: Updated `apps/tenant/public/sw.js` (versioned cache, static cache-first, HTML network-first with `/app/offline` fallback, never caches `/api/*` or `/admin/*`, user-triggered `SKIP_WAITING`, `push`/`notificationclick` handlers) and added `"Update available, reload"` toast in `apps/tenant/src/components/pwa-register.tsx`.
  - `F-33`: Added global `InstallProvider` in root layout (`apps/tenant/src/components/install-provider.tsx`) capturing `beforeinstallprompt` early, showing dismissible banner only after first booking saved, and detecting iPadOS (`MacIntel` + `maxTouchPoints > 1`).
- **Not started (per plan):** `F-34` (offline IndexedDB / queue / `SyncStatusLine` conflict prompt) remains not started until phase 6 of `ui_work_plan.md`.
- **Checks:** Running Phase 7 verification below.

## Phase 8 (2026-12-13)
- **Fixed:**
  - `F-37`: Removed `AGENTS_NEW.md` and `ui_work_plan_new.md`; updated `AGENTS.md` §3 workspace layout and run/test commands.
  - `F-38`: Added `/signin` -> `/login` redirect (`apps/tenant/src/app/signin/page.tsx`) and updated `ui_work_plan.md` §9 to document `/login` as canonical.
  - `F-39`: Expanded `tests/e2e/counterdesk.spec.ts` to cover `/team`, `/billing`, `/reports`, `/dev/components`, dark mode (`colorScheme: 'dark'`), 390px touch-target bounding boxes, and `/offline`.
- **Final checks:** Running final workspace `typecheck`, `lint`, and unit tests.
