# ui_build_flaws_tobefixed.md: Counter Desk SaaS UI review

Review of the frontend as built on 13 Dec 2026 (`apps/tenant`, `apps/master`, `packages/ui-tokens`, `packages/contracts`, `tests/e2e`).
Written for the agent that will fix it. Read `AGENTS.md` and `ui_work_plan.md` first. If the tech stack lock in `ui_work_plan.md` §7 is present, it applies.

**Not reviewed:** `apps/api`, `openapi.yaml`, `customers/[id]`, `/tenants` picker, master `audit-log` and `platform-users`. Review them in the next pass.

## How to use this file
1. Work in the order in "Fix order" at the bottom. One commit per ID, message `fix(F-xx): ...`.
2. Items tagged **[VERIFY]** must be reproduced (run the app or test) before changing code. If it does not reproduce, write that in `docs/ui-progress.md` and move on.
3. Items tagged **[ASK JOSHUA]** need a decision from the backend owner. Do not guess. Put the question in `docs/ui-questions.md` and use the stated default.
4. Do not edit `apps/api`. If a fix needs a backend change, write exactly what is needed in `docs/ui-questions.md`.
5. Every fix needs a test (unit, component or Playwright) unless marked "visual only".

**Severity:** **P0** = breaks a core flow, loses data, or is a security hole. **P1** = violates the spec or plan, or hurts real use. **P2** = polish, consistency, cleanup.

## Summary
| ID | Sev | Problem |
|---|---|---|
| F-01 | P0 | "Open in WhatsApp" always reports "pop-up blocked" and never logs the open |
| F-02 | P0 | Token refresh race logs users out and can burn rotating refresh tokens |
| F-03 | P0 | Money inputs block or silently drop paise (data corruption on edit) |
| F-04 | P1 | Idempotency keys change on every submit, so retries create duplicates |
| F-05 | P1 | Days and times use the device time zone, not the tenant's |
| F-06 | P1 | Bookings strip jumps on every click; silent 100-row truncation; 3 requests per click |
| F-07 | P1 | Row WhatsApp actions and Done button do not follow spec §3.1 |
| F-08 | P1 | `?new=1` opens an uninitialised form and keeps the param |
| F-09 | P0 | Destructive and money actions have no confirmation (full refund in one click) |
| F-10 | P1 | Search fires a request per keystroke, flashes the list, can show stale results |
| F-11 | P1 | Practitioners get a raw "Customer UUID" field |
| F-12 | P1 | Sign-up drops the verified OTP; phone is never proven |
| F-13 | P2 | Sign-in screen does not match design C1 |
| F-14 | P1 | Reports print raw values and lack period and charts **[VERIFY]** |
| F-15 | P0 | Master dashboard shares the origin with the tenant app and API |
| F-16 | P1 | Tokens in localStorage plus a weak CSP |
| F-17 | P1 | Tenant CSV export is malformed and open to spreadsheet formula injection |
| F-18 | P1 | Impersonation overwrites the browser's normal tenant session |
| F-19 | P2 | Owner types other people's passwords |
| F-20 | P1 | Design tokens contradict the spec and refs (radii, display font) |
| F-21 | P1 | Ref styling not applied (pill CTAs, dark nav, big numbers, shadows) |
| F-22 | P1 | No shared UI package; master duplicates every control inline |
| F-23 | P2 | Master screens are thinner than designs D1-D4 |
| F-24 | P2 | Dead scaffold component in master |
| F-25 | P1 | Touch targets under 48 px |
| F-26 | P1 | Dialogs and forms fail basic accessibility |
| F-27 | P1 | Whole shell remounts on every navigation |
| F-28 | P2 | Theme flash; master ignores the system theme |
| F-29 | P2 | Money tiles can overflow at 360 px **[VERIFY]** |
| F-30 | P2 | Hardcoded English, English-only plurals, raw ISO dates |
| F-31 | P1 | PWA manifest incomplete (SVG-only icon, wrong start URL, no iOS icon) |
| F-32 | P1 | Service worker caches nothing useful, so offline start fails |
| F-33 | P1 | Install button never appears (listener attached too late) |
| F-34 | P2 | Offline is not built; copy must not imply it |
| F-35 | P1 | Stack and versions differ from the tech stack lock |
| F-36 | P1 | Libraries from the plan are missing, so logic is hand-rolled |
| F-37 | P2 | Stray duplicate files (`AGENTS_NEW.md`, `ui_work_plan_new.md`) |
| F-38 | P2 | Required docs and component gallery missing |
| F-39 | P2 | Test coverage gaps |

## What is good (keep it)
Permission-aware navigation via `canTenant`; lifecycle banners (trial, past due, suspended, read-only impersonation with countdown); plan-limit warning and upgrade prompt; segmented card progress bar; token file with matched dark pairs; centralised `packages/contracts`; Playwright tests with axe and horizontal-overflow checks; separate stacked-card view for the master tenant table.

---

## A. Core flow bugs

### F-01 [P0] "Open in WhatsApp" always fails
- **Where:** `apps/tenant/src/components/ui/whatsapp-composer.tsx`, `handleOpenWhatsApp`
- **Problem:** `window.open(link, '_blank', 'noopener,noreferrer')` always returns `null` (that is how `noopener` works). The code treats `null` as "pop-up blocked", shows an error and **returns before `/messages/opened` is called**. WhatsApp may open, but nothing is logged and the user sees an error. `navigator.clipboard.writeText` also has no error handling.
- **Fix:**
  1. Open the link with a real anchor click (create an `<a href target="_blank" rel="noopener noreferrer">` and click it) or `window.open(link, '_blank')` then `win.opener = null`. Never use `noopener` in the features string if you read the return value.
  2. Call `/messages/opened` right after the open attempt. Treat a `null` return as a failure only when `noopener` is not used.
  3. Wrap clipboard in `try/catch` with a fallback (select the textarea text) and a visible message.
  4. Test that Standalone PWA mode on iOS still opens WhatsApp.
- **Done when:** a unit test shows the open is logged exactly once per tap and no pop-up error appears when the open succeeds.
- **Note:** The Shop setting "WhatsApp app" (WhatsApp / Business) is saved but never used. **[ASK JOSHUA]** hide it on web, or implement an Android intent link. Default: hide it on web.

### F-02 [P0] Token refresh race logs people out
- **Where:** `apps/tenant/src/lib/auth-context.tsx`, `apps/master/src/lib/master-auth-context.tsx`
- **Problem:**
  - On startup `fetchMe` is built from a render where `tokens` is still `null`, so `refreshAccessToken` returns `null` immediately. An expired 15-minute access token then ends in `persistTokens(null)` and a forced logout. The effect also re-runs when `fetchMe` changes identity, so `/me` is fetched twice and the two runs race.
  - Parallel requests that all get 401 each call refresh with the same refresh token. Spec §5 uses **rotating** refresh tokens, so the second call can be treated as token reuse and revoke the session.
  - Any error (including a network error) in the startup fetch clears the tokens.
- **Fix:**
  1. Keep tokens in a `useRef`; run bootstrap once (`[]` deps).
  2. One shared in-flight refresh promise (single-flight); all 401s await it.
  3. Clear tokens only when refresh itself returns 401/403, never on network errors or 5xx.
  4. Listen to the `storage` event so one tab's refresh/logout updates other tabs.
  5. Same fix in the master context.
- **Done when:** a test with an expired access token and valid refresh token opens the app logged in with a single `/me` call; 5 parallel 401s trigger exactly one refresh call.
- **[VERIFY]** by setting a 5-second access token in dev.

### F-03 [P0] Money inputs lose paise
- **Where:** bookings (expected charge), cards (total, advance), card detail (payment), master plans (monthly price).
- **Problem:**
  - `<input type="number" min=... >` without `step` defaults to step 1, so values like `499.50` are **invalid and block the form**.
  - Edit forms load `Math.round(price_minor / 100)`, so ₹499.50 shows as 500 and **saving writes ₹500**.
  - Amounts are built with `Number(x) * 100`.
- **Fix:** add `parseMoneyToMinor(text, currency)` and `minorToInput(minor, currency)` in `format.ts` (string-based, no float math, 2 decimals, rejects negatives and more than 2 decimals). Use `type="text" inputMode="decimal"`. Use them everywhere amounts are entered or pre-filled.
- **Done when:** unit tests: `"499.50"` → 49950; `"0.1"` → 10; `"1,600"` → 160000; edit round-trip is lossless.

### F-04 [P1] Idempotency keys change on every submit
- **Where:** bookings, cards, customers, card status/visits/payments, inline customer (`...-${Date.now()}`).
- **Problem:** a retry after a dropped network creates a new key, so the duplicate is accepted. Inline customer creation then appointment failure leaves an orphan; a retry creates a second customer (duplicate phone error).
- **Fix:** create the key with `crypto.randomUUID()` once when the form opens (or per button intent) and keep it in a ref until the request succeeds. Remember the created inline customer id in state and reuse it on retry.
- **Done when:** a test that fails the first POST and retries sends the same `Idempotency-Key`.

### F-05 [P1] Wrong time zone
- **Where:** `bookings/page.tsx` (`toDateKey`, `new Date(...)`, `.toISOString()`), `today/page.tsx` fallbacks.
- **Problem:** day keys and conversions use the **device** zone. Spec: store UTC, show tenant zone. A support agent impersonating from another country, or a travelling owner, sees appointments on the wrong day and saves them at the wrong hour.
- **Fix:** helpers `dayKeyInZone(iso, tz)`, `zonedLocalToIso(date, time, tz)`, `todayInZone(tz)` built on `Intl.DateTimeFormat` parts; use `me.active_tenant.timezone` everywhere. Remove silent `'Asia/Kolkata'` fallbacks except in tests.
- **Done when:** with the browser set to `America/New_York` and tenant `Asia/Kolkata`, a 10:00 appointment appears on the correct day and round-trips to the same UTC value.

### F-06 [P1] Bookings strip and fetching
- **Where:** `bookings/page.tsx`
- **Problem:**
  - The 7-day strip is `selected ±3`, so the selected day is always in the middle and the **whole strip shifts on every click**. Design A2 shows a fixed week with the selected day highlighted.
  - Every click refetches appointments, customers (limit 100) and team (3 requests).
  - `limit=100` with no pagination: a busy week is silently cut and the strip counts become wrong.
  - Header shows raw `2026-12-13`; weekday uses hard-coded `en-US`.
- **Fix:** fixed week (start day from locale or tenant setting) with prev/next week; query the week once and cache; fetch customers/team once; add cursor "Load more" (or fetch per day plus a counts endpoint, ask Joshua); format the header as `Sat, 13 Dec`.

### F-07 [P1] Row actions do not follow spec §3.1
- **Where:** `bookings/page.tsx`, `today/page.tsx`
- **Problem:** every non-done row shows "Message" with the confirm template. Spec: **Confirm** (booked), **Message** (confirmed), **Send reminder** (tomorrow's list), **Say thanks** (done). Done button shows for any non-done status including cancelled and no-show, and on future days; spec says "on or after the day". Cancelled and no-show rows still offer WhatsApp.
- **Fix:** status→action map: booked → "Confirm" (template `confirm`); confirmed → "Message" (default template `confirm`; **[ASK JOSHUA]** if another template is wanted); done → "Say thanks" (`thanks`); cancelled/no_show → none. Done button only for booked/confirmed and when the appointment date is today or earlier (tenant zone). Today's "Notify/Opened" label becomes the pill "Message opened" once logged.

### F-08 [P1] `?new=1` opens an uninitialised form
- **Where:** `bookings/page.tsx`, `cards/page.tsx`
- **Problem:** the modal opens from `window.location.search` without calling `openCreateModal`, so customer, service and date fields are empty/default and the param stays in the URL (reload re-opens it).
- **Fix:** use `useSearchParams`, open through the same function as the button after data is loaded, then `router.replace` to remove the param.

### F-09 [P0] No confirmation on destructive and money actions
- **Where:** card detail "Delete card"; Shop "Clear sample data"; Team "Deactivate" and role change; master tenant "Suspend" (hard-coded reason), "Extend trial (+7d)" (hard-coded), master billing "Refund" (**full invoice, hard-coded reason "Admin refund", one click**).
- **Fix:** shared `ConfirmDialog` that states the consequence and counts (spec §3.2 for customers). Master: suspend needs a reason field; extend trial needs a days field; refund needs amount, reason and an explicit confirm. Show success and error feedback; no unhandled promise rejections (`.then()` without `.catch()` in Shop and master settings).

### F-10 [P1] Search and list loading
- **Where:** cards, customers, master tenants (and any list with a query).
- **Problem:** a request per keystroke, the list is replaced by skeleton rows on every keystroke (flicker), no abort, so a slow earlier response can overwrite a newer one. Cards `loadCards` depends on `customerId`, which it sets itself, causing a second fetch.
- **Fix:** adopt TanStack Query (planned in `ui_work_plan.md` §7): debounce 300 ms, keep previous data while refetching, show skeleton only on first load, abort stale requests, remove self-triggering dependencies.

### F-11 [P1] Practitioners see a "Customer UUID" input
- **Where:** `cards/page.tsx` (create form when the customer list is empty)
- **Problem:** practitioners cannot list customers (known spec gap, `AGENTS.md` §12 item 5). The form falls back to typing a UUID.
- **Fix:** remove the UUID field. **[ASK JOSHUA]** until decided: hide "New card" for roles that cannot view customers. Also replace the plain `<select>` of 100 customers (cards and bookings) with a searchable combobox that queries the server.

### F-12 [P1] Sign-up drops the verified OTP
- **Where:** `login/page.tsx` (`needs_onboarding` → `router.push('/setup')`), `setup/page.tsx`
- **Problem:** the verified destination and code are discarded. Setup asks for the phone again and calls the public `POST /tenants` with an unverified number, so phone ownership is never proven.
- **Fix:** **[ASK JOSHUA]** have OTP verify return a short-lived signup token; carry it to setup, prefill the verified phone/email as read-only, send the token with `POST /tenants`. Implement design C2 as two steps (step 2: country, time zone, sample data) and the "Your workspaces" list. Do not hard-code `country_code: '91'` and `currency: 'INR'` without a visible field.

### F-13 [P2] Sign-in does not match design C1
- **Where:** `login/page.tsx`
- **Problem:** opens with a "Channel" dropdown; the OTP field is a single text input without `autoComplete="one-time-code"`; no 6-box code input; resend is 30 s (design 24 s); no phone input with country code; Password tab competes with OTP.
- **Fix:** phone-first with `+91` prefix component, 6-box code input (paste support, `autocomplete="one-time-code"`, `inputMode="numeric"`), email OTP as a small link, Password as a secondary link. Desktop split layout should use the refs' style (F-21).

### F-14 [P1] Reports are raw **[VERIFY]**
- **Where:** `reports/page.tsx`
- **Problem:** cells print `String(row[h])`. If the API returns paise columns (names ending `_minor`) they appear as raw integers (e.g. 160000). No date range, no charts, headers are just snake_case with spaces. Spec §3.6 needs period selection and per-practitioner and per-day views; export ignores any range.
- **Fix:** column definitions per report with types (`money`, `date`, `percent`, `count`), formatted output, date-range picker, simple charts (planned Recharts), CSV request includes the range.

---

## B. Security

### F-15 [P0] Master dashboard shares the origin with tenant app and API
- **Where:** `infra/nginx/counterdesk.conf`, `scripts/proxy.mjs`, both `next.config.ts` (`basePath: '/app'` and `'/admin'`), `.env.example` ("Single Origin"), `admin-api.ts` (rewrites `/admin/v1` to `/api/admin/v1`).
- **Problem:** spec §4 says the master dashboard runs **on its own domain and never shares sessions or tokens**. On one origin, `localStorage` is shared, so an XSS bug in the tenant app can read `counterdesk_master_tokens`. The API admin path also changed from `/admin/v1` (spec §7, `AGENTS.md` §4) to `/api/admin/v1`.
- **Fix:** **[ASK JOSHUA]** decision needed. Recommended: separate hostnames (`app.`, `admin.`, `api.`), no `basePath`, separate CSP and cookies per host, update nginx and CORS, restore `/admin/v1` or update the spec and `AGENTS.md`. Until decided, do not add anything else that depends on the shared origin.

### F-16 [P1] Tokens in localStorage and weak CSP
- **Where:** both auth contexts; both `next.config.ts` headers.
- **Problem:** access **and refresh** tokens are in `localStorage`; the CSP allows `'unsafe-inline'` and `'unsafe-eval'` for scripts. Spec §11 asks for a strict CSP and HttpOnly cookies where cookies are used. Together these make a single XSS bug a full account takeover.
- **Fix:** (1) `unsafe-eval` only in development; production uses a nonce-based CSP through Next middleware. (2) **[ASK JOSHUA]** move the refresh token to an `HttpOnly; Secure; SameSite` cookie set by the API and keep the access token in memory. If the backend change is postponed, do (1) now and log the rest.

### F-17 [P1] Malformed and unsafe CSV export (master tenants)
- **Where:** `master/src/app/tenants/page.tsx`, `exportCsv`
- **Problem:** values are wrapped in quotes without escaping inner quotes; a tenant name starting with `=`, `+`, `-` or `@` runs as a formula when staff open the file; only the loaded page of rows is exported.
- **Fix:** use a shared `toCsv` that escapes quotes and prefixes dangerous leading characters with `'`, or better request a server-side export of **all filtered rows**. Unit-test it with `=HYPERLINK(...)`, quotes and commas.

### F-18 [P1] Impersonation replaces the browser's normal session
- **Where:** `tenant/src/app/impersonate/page.tsx`, `auth-context.tsx`
- **Problem:** the impersonation token is saved with `setSessionTokens` into the normal `counterdesk_tenant_tokens` key in `localStorage`, with an empty refresh token. It overwrites any real tenant login in that browser and survives after the tab closes, while the countdown lives in `sessionStorage`.
- **Fix:** keep the impersonation token in `sessionStorage` only (tab scoped) under its own key, never persist it, and read both token and expiry from there. The banner "Exit" button clears only that key and closes or redirects the tab.

### F-19 [P2] Owner types other people's passwords
- **Where:** `team/page.tsx` (invite form "Initial password"), `setup/page.tsx` (password optional)
- **Problem:** spec uses OTP login; the owner choosing a colleague's password is a weak flow.
- **Fix:** **[ASK JOSHUA]** remove the password field; invited users sign in by OTP. Default: hide the field and keep API support.

---

## C. Design fidelity

### F-20 [P1] Tokens contradict the spec and refs
- **Where:** `packages/ui-tokens/src/tokens.css`
- **Problem:** radii are 4/6/8 px with the comment "minimal utility-first". `ui_work_plan.md` §4 asks cards 20-24 px, controls 14-16 px, pills fully round. **Bricolage Grotesque** (heading font required by the spec) is missing; only Inter and JetBrains Mono are loaded. `--cd-touch-min: 48px` exists but nothing uses it.
- **Fix:** update radii tokens; add `--cd-font-display` (Bricolage Grotesque via `next/font`) for headings and big numbers; apply the touch token (F-25); add the amber highlight token usage rules from the plan. Show before/after screenshots against `docs/ui-refs/`.

### F-21 [P1] Ref styling not applied
- **Problem:** the refs were saved in `docs/ui-refs/` but the UI is a generic utility look. Missing: pill buttons (desktop primary with trailing arrow circle), circular icon buttons for header actions, dark bottom bar with an accent active pill on phones, dark rail on desktop, large display numbers on stat tiles, soft shadows, avatars/initials in more places, warmer spacing.
- **Fix:** implement the "Take from the refs" list in `ui_work_plan.md` §3 in the shared components (F-22). Do not copy ref copy, icons or photos.

### F-22 [P1] No shared UI package
- **Where:** primitives live in `apps/tenant/src/components/ui/`; `apps/master` repeats long `className` strings for cards, inputs, buttons, pills and error banners in every page; `packages/ui` from the plan does not exist.
- **Fix:** create `packages/ui` and move/extend: Button, IconButton, StatusPill, Card, StatTile, Input, PhoneInput, Select/Combobox, Sheet/Dialog (Radix), ConfirmDialog, Banner, EmptyState, Skeleton, DataTable (stacked on small screens), UsageBar, SegmentedProgress, SyncStatusLine. Both apps import from it. Add the `/dev/components` gallery (light, dark, all states).

### F-23 [P2] Master screens thinner than D1-D4
- **Problem:**
  - Tenants: status pills are all grey (design uses colours); plan filter is hard-coded Starter/Growth/Pro although plans are data; no type filter.
  - Tenant detail: usage is plain text, not bars with the 80% warning; missing Change plan, soft delete (30-day restore), export tenant data, tabs; `Period ends` prints an empty value when null.
  - Overview: no "new tenants per week" chart, churn, top tenants or date range; "needs attention" rows show `status · plan` instead of a reason pill (payment failed, 92% of limit, trial ends in 2 days).
  - Plans: no feature switches, no blank-price state, no per-tenant flag overrides UI.
  - No dedicated Support module (announcements are in Settings; impersonation is in tenant detail, which is acceptable).
- **Fix:** bring each screen to the PDF's Part 2 D1-D4 and §4. Read plan list from the API.

### F-24 [P2] Dead scaffold
- **Where:** `apps/master/src/components/master-overview-shell.tsx` (placeholder "Phase 1 Ready" table and Tailwind classes such as `bg-sidebar` that do not exist) and `apps/master/test/overview.test.tsx` if it only tests this.
- **Fix:** delete both unless something imports them; test the real overview page instead.

---

## D. Responsive, accessibility, language

### F-25 [P1] Touch targets under 48 px
- **Where:** `Button` min-h 44; filter chips 36; row buttons 38-40; sidebar links 44/40; theme and sign-out 40; master controls 38-42.
- **Fix:** minimum 48 px for touch interactions in shared components (use `--cd-touch-min`); smaller visual size is fine only if the hit area is padded to 48 px. Add a Playwright check measuring bounding boxes of `button, a, input, select` at 390 px.

### F-26 [P1] Dialogs and forms fail accessibility
- **Where:** `ModalDialog` in `primitives.tsx`; labels in bookings (customer), cards form, payment, team invite, master login, master plans.
- **Problem:** no focus trap or focus restore, no `aria-labelledby`, no background scroll lock, no backdrop click, Escape handled on `window`; many `<label>` elements have no `htmlFor`, so inputs are unlabeled for screen readers. Master drawer has no focus handling or `aria-expanded`.
- **Fix:** build Dialog/Sheet on Radix; give every field an id + label; add `aria-live` to success/error messages; run axe with **modals open**.

### F-27 [P1] Shell remounts on every navigation
- **Where:** every page renders its own `<AppShell>` (tenant) or `<MasterShell>` (master).
- **Problem:** sidebar, banners, impersonation timer and online listeners are recreated on each route; the app flashes "Loading workspace..." and loses shell state.
- **Fix:** move the shell into shared route-group layouts (`app/(app)/layout.tsx`), keep per-page `title` via a small context or metadata.

### F-28 [P2] Theme flash and inconsistent default
- **Where:** both auth contexts and root layouts.
- **Problem:** the saved theme is applied after hydration (flash); master defaults to `'light'` while tenant defaults to `'system'`. Spec says follow the system.
- **Fix:** inline script in `<head>` that sets `data-theme` before paint; default to system for both.

### F-29 [P2] Possible overflow at 360 px **[VERIFY]**
- **Where:** card detail money tiles (`grid-cols-3` with `text-2xl font-mono`), Today counters.
- **Fix:** `grid-cols-1 sm:grid-cols-3` or smaller type with `min-w-0` and truncation; test with `₹1,00,000` at 360 px and 200% text zoom.

### F-30 [P2] Language and formats
- **Problem:** all strings are hard-coded English; `formatCount` is an English-only plural helper (the plan forbids this pattern); weekday uses `en-US`, other formatters `en-IN`; raw ISO dates are shown (bookings header, card due date, invoices, `.slice(0, 10)` in many places); templates are labelled `confirm / reminder / status / thanks` instead of "Confirm booking / Reminder / Status update / Thank you".
- **Fix:** i18next with ICU plurals; locale and time zone from `/me`; one `formatDate`, `formatDateTime`, `formatNumber` set; resource files for all strings; human template names; tapping placeholder chips inserts them into the template textarea.

---

## E. PWA

### F-31 [P1] Manifest incomplete
- **Where:** `apps/tenant/public/manifest.webmanifest`, `layout.tsx`
- **Problem:** only an SVG icon with `purpose: "any maskable"` (should be separate entries); no PNG 192 and 512; no maskable PNG; no `id`; `start_url: "/app"` causes a redirect hop (use `/app/today`); no iOS `apple-touch-icon`; single `theme_color` for both schemes; no `lang`, `categories` or shortcuts.
- **Fix:** add PNG icons (192, 512, maskable 512, 180 apple), `id`, `start_url: "/app/today?source=pwa"`, link tags for apple icon, `theme-color` with `media` for light/dark, optional shortcuts (New appointment, New card).

### F-32 [P1] Service worker does not provide offline start
- **Where:** `apps/tenant/public/sw.js`
- **Problem:** caches only three URLs, never `cache.put`s anything, never caches `/_next/static/*` or visited pages, so an offline cold start has no JS or CSS. `skipWaiting` + `clients.claim` run with no user prompt; the cache name is fixed (`v2`), not tied to the build; no push handler.
- **Fix:** follow the Next.js PWA guide: precache the built static assets (build-time manifest), cache-first for hashed static files, an `/app/offline` fallback for navigations, network-first for HTML, **never cache `/api/*`**, per-build cache version, "Update available, reload" toast, `push` and `notificationclick` handlers (phase 6). Test with Playwright offline mode.

### F-33 [P1] Install button never appears
- **Where:** `shop/page.tsx`
- **Problem:** the `beforeinstallprompt` listener is registered only while the Shop page is open. The browser fires the event once early, so by the time the user navigates to Shop it is gone. The iPhone hint ignores iPadOS and shows only on Shop.
- **Fix:** global `InstallProvider` in the root layout that captures and stores the event; show a dismissible banner **after the first booking is saved**; keep the button in Shop. iOS/iPadOS: detect Safari (`navigator.maxTouchPoints > 1` with a Mac user agent), show the 3-step Share → Add to Home Screen guide, hide when `display-mode: standalone`. Ask notification permission only after a tap, and on iOS only when installed.

### F-34 [P2] Offline is not built
- **Problem:** the shell just shows "Offline — reconnect to load or save". No IndexedDB, queue, `SyncStatusLine` or conflict prompt. This is **planned for phase 6**, not a defect, but it must not be reported as done.
- **Fix:** keep the honest copy; log it as "not started" in `docs/ui-progress.md`. Do not claim "PWA offline" until F-32 and the phase 6 work are done.

---

## F. Stack and libraries

### F-35 [P1] Stack differs from the tech stack lock
- **Found:** Next `^15.1.4` (lock: 16.x), Tailwind `^3.4.17` with `tailwind.config.ts` and `@tailwind` directives (lock: v4, CSS-first), caret ranges everywhere (lock: exact versions), `vitest ^2.1.8`, `pnpm 9.15.9`, `engines.node >=20`, CI Node 22, `@next/eslint-plugin-next` pinned to `15.5.29` while `next` is a range, no `.nvmrc`, `docs/ui-decisions.md` missing.
- **Note:** this build likely used the older plan (`ui_work_plan_new.md` has no stack lock), so this is a process gap, not carelessness.
- **Fix (after Joshua sends the lock):**
  1. Do it in its own branch before the design refactor, because it touches every config file.
  2. Look up current stable versions from the registry; install exact versions; commit `pnpm-lock.yaml`; write them to `docs/ui-decisions.md`.
  3. Upgrade Next to 16.x and React 19.x, run the official codemod; check async `params` usage.
  4. Migrate Tailwind to v4 (`@import "tailwindcss"`, `@theme` tokens, remove the JS config).
  5. Set `.nvmrc`, `engines`, `packageManager`, `.npmrc save-exact=true`, update CI.
  6. Zero peer-dependency warnings; no `--force`.

### F-36 [P1] Planned libraries missing, so logic is hand-rolled
- **Missing from `package.json`:** TanStack Query, React Hook Form + Zod, Radix UI, i18next, MSW, Dexie, TanStack Virtual, Recharts.
- **Effect:** each page re-implements loading, error and cache state with `useState/useEffect` (source of F-10, F-26, F-06); forms have no validation; no mock layer, so the UI cannot run without the real API; large lists are not virtualised.
- **Fix:** add the libraries listed in `ui_work_plan.md` §7 in the order they are needed (Query → Radix → RHF/Zod → i18next → MSW → Virtual → Recharts → Dexie), converting pages one by one.

---

## G. Housekeeping

### F-37 [P2] Stray duplicate files
- `AGENTS_NEW.md` is an older copy of `AGENTS.md` (still says Flutter, still says "layout not created yet"). `ui_work_plan_new.md` is an older copy of the plan without the stack lock.
- **Fix:** delete them (or merge anything unique), update `AGENTS.md` §3 layout to the real structure (`apps/api`, `apps/tenant`, `apps/master`, `packages/contracts`, `packages/ui-tokens`) and add the real run/test commands (`pnpm dev`, `pnpm test`, `pnpm test:e2e`).

### F-38 [P2] Required docs and gallery missing
- Missing: `docs/ui-decisions.md`, `docs/ui-questions.md`, `docs/ui-progress.md`, `/dev/components`, `.nvmrc`, Playwright screenshots for compact/medium/large widths.
- Decide the canonical sign-in route (`/login` is used by code and tests; the plan says `/signin`). Keep `/login`, update the plan, keep the redirect.

### F-39 [P2] Test gaps
- Current e2e runs axe and overflow on only five tenant routes and six master routes. Add: login, setup, card detail, team, billing, reports; **dialogs open**; dark mode; 360 px and 200% text zoom; offline load and install prompt behaviour (F-32, F-33); touch-target size (F-25).
- Unit tests needed for: money parsing, zoned date helpers, CSV escaping, single-flight refresh, WhatsApp open logging, status→action map.
- `apps/tenant/test/home.test.tsx` asserts English plural helpers (will change with F-30).

---

## Fix order
1. **Core P0 bugs (small, independent):** F-01, F-02, F-03, F-09.
2. **Data correctness:** F-04, F-05, F-06, F-07, F-08, F-10, F-11.
3. **Security quick wins:** F-17, F-18, CSP part of F-16. Raise F-15, F-12, F-16 (cookies), F-19 with Joshua now because they need backend or infra decisions.
4. **Stack lock upgrade:** F-35 (own branch, before design work).
5. **Shared UI and design:** F-22, F-20, F-21, F-25, F-26, F-27, F-28, F-24, F-23, F-36.
6. **Language and formats:** F-30, F-13, F-14, F-29.
7. **PWA:** F-31, F-32, F-33; then phase 6 offline (F-34).
8. **Housekeeping and tests:** F-37, F-38, F-39.

After each group: run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e` and add a short entry to `docs/ui-progress.md` (what was fixed, what is still open, what needs Joshua).
