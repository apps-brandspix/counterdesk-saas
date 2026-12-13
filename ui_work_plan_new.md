# ui_work_plan.md: Counter Desk SaaS frontend

Plan for the agent (and human) building **all UI**: the tenant app and the master dashboard.
Backend is built by someone else. Do **not** edit backend code.
v0.1, 12 Dec 2026.

## 0. Read first
1. `AGENTS.md` (product rules, roles, data rules, conflict list).
2. `Counter Desk SaaS Developer Specification.pdf`, **pages 3-6 and 9-14 for behaviour, pages 18-22 for the screens you must build.**
3. `docs/ui-refs/` (visual mood references, see §3).

**Priority when sources disagree:** PDF (screens and rules) > this file > `AGENTS.md` for anything frontend > visual refs.
`AGENTS.md` §3 says the tenant app is Flutter. This plan proposes a **PWA** instead, which is **pending the product owner's confirmation**. Build the PWA unless Joshua says otherwise.

## 1. Goal
Build one consistent UI that works on phone, tablet and desktop, on Android, iOS, Windows, macOS and Linux, as an **installable, responsive, adaptive PWA**.
- Same features everywhere. Only the *layout* adapts.
- Frontend works against a **mock API** until the real one exists.
- Dark mode on every screen. Light and dark follow the system setting.

Out of scope: backend, billing logic, WhatsApp Cloud API screens (Phase 2, keep behind a feature flag), customer booking page (Phase 3), a public marketing site (not in the spec; do not build unless asked).

## 2. Decisions still open (do not guess, use the default)
| # | Question | Working default |
|---|---|---|
| 1 | PWA instead of Play Store / App Store apps | PWA |
| 2 | Offline for staff (spec says web is online-only in v1) | Build offline reads + queued writes in phase 6 |
| 3 | Plan limits differ between spec §9 and UI screens | Never hardcode limits; read from `/me` |
| 4 | Workspace setup "step 2 of 2" is not designed | Step 2 = country code, time zone, load sample data (optional) |
| 5 | Brand name, logo, domain | Text wordmark "Counter Desk" |
| 6 | Master dashboard nav shows 8 items but spec has more modules | See §10 |

Mark unresolved places in code with `// TODO(open-decision #n)`.

## 3. Design direction
Refs (saved in `docs/ui-refs/`): a warm mobile app with a dark bottom bar, and a bold desktop page in deep green with an orange pill button. **They set the mood only. Do not copy their layouts, copy, icons or photos.**

**Take from the refs**
- Soft rounded surfaces, large radii, subtle shadows, no heavy borders.
- Big confident numbers with small muted labels (Today counters, reports, MRR).
- Pill buttons; primary desktop action may have a trailing arrow circle.
- Circular icon buttons in headers (search, notifications).
- Dark bottom bar on phones with the active tab as an accent pill.
- Segmented progress bars on cards, status shown as soft pills.
- Generous whitespace, one idea per card.

**Do not take**
- Food, pet or photography content. This is a work tool, so no large photos.
- A second accent. The ref's orange is just our **amber** status colour. Use it for warnings and small highlights only.
- Layouts that contradict the PDF's Part 2 screens. Those screens are the structure; refs only polish them.

## 4. Design tokens
**Locked by the spec:** accent `#0E7A58`; background `#F2F5F3` (light) / `#0D1511` (dark); fonts Bricolage Grotesque (headings), Inter (body), JetBrains Mono (numbers, codes) with system fallbacks; status pill colours green, amber, red, blue, grey.

**Proposed starting values (check WCAG 2.1 AA contrast with a tool before finalising):**
| Token | Light | Dark |
|---|---|---|
| surface | `#FFFFFF` | `#16211B` |
| text | `#0F1B15` | `#E7EFEA` |
| text-muted | `#5B6B63` | `#93A59B` |
| border | `#DDE5E0` | `#24332B` |
| pill green | bg `#DDF3EA` text `#0B5C43` | tinted dark |
| pill amber | bg `#FDEBD0` text `#8A4B08` | tinted dark |
| pill red | bg `#FBDADA` text `#9B1C1C` | tinted dark |
| pill blue | bg `#DCE8FB` text `#1E4FA0` | tinted dark |
| pill grey | bg `#E6EBE8` text `#46544D` | tinted dark |

Radius: cards 20-24 px, controls 14-16 px, pills fully round. Spacing on a 4 px grid. Define everything as CSS variables in one file (`tokens.css`). **No raw hex in components.**
Fonts are self-hosted (not from a CDN), so they also work offline.
Type: headings Bricolage Grotesque 600-700, body Inter 16 px, mono for card numbers (`RC-1004`), IMEI and file numbers, tabular numerals for money. Use `rem` so text scales to 200% without clipping.

## 5. Responsive and adaptive rules
One component set. Only the shell and arrangement change.
| Width | Name | Navigation | Forms | Lists |
|---|---|---|---|---|
| < 600 | compact | bottom tab bar | bottom sheets | single column |
| 600-899 | medium | bottom tab bar | bottom sheets | 2-column cards where useful |
| 900-1279 | expanded | left rail | centred dialogs | list + detail pane |
| >= 1280 | large | left rail (labels) | centred dialogs | list + detail pane, max content width about 1200 px |

Other rules:
- Tabs: Today, Bookings, Customers, Cards, Shop. Same order everywhere.
- Prefer container queries inside components; media queries only in the shell.
- Touch targets at least 48 px. Pointer-only hover effects. Visible focus rings and full keyboard use on desktop.
- Handle iOS safe areas (`viewport-fit=cover`, `env(safe-area-inset-*)`) and use `dvh`, not `vh`.
- Respect `prefers-reduced-motion`.
- Virtualise any list that can reach 1,000 rows (TanStack Virtual).
- Cold start under 3 s on a mid-range Android. Keep the initial JS small and lazy-load reports and charts.
- Test 360 to 1920 px wide. Nothing may scroll horizontally at any width, except wide tables inside their own scroll container.

## 6. PWA requirements (tenant app)
- `manifest.webmanifest`: name, short_name, `display: standalone`, `start_url`, `scope`, theme and background colours, icons 192 and 512 plus **maskable**, `apple-touch-icon`.
- Service worker (tooling per the §7 lock): precache the app shell, runtime-cache fonts and icons, show an "Update available, reload" toast on new versions.
- **Never cache API responses in the service worker.** Offline data lives in IndexedDB (Dexie) under the offline rules in §13.
- Install experience per platform:
  | Platform | Behaviour |
  |---|---|
  | Android Chrome, desktop Chrome/Edge | Catch `beforeinstallprompt`; show an "Install app" button in Shop settings and a dismissible banner **after the first booking**, never on first load |
  | iPhone / iPad Safari | No prompt exists. Show a clear 3-step visual guide: Share, Add to Home Screen, Add. Detect installed mode (`display-mode: standalone`) and hide the guide |
  | Safari on Mac | Works as a website; "Add to Dock" guide only |
  | Firefox desktop | Works as a normal website; no install UI |
- Push notifications: ask permission **only after a user tap**, with a plain-language reason first. On iPhone it only works after the app is installed (iOS 16.4+), so show the install guide before the notification option. Register the subscription with `POST /devices`.
- The master dashboard needs responsive layout and a manifest at most. **No offline caching** there (billing data must never be stale).

## 7. Tech stack lock (mandatory)
The stack below is **fixed**. Do not add, swap or upgrade anything outside it without asking Joshua. (The PWA itself is still pending the product owner's approval, see §2.)
| Need | Choice |
|---|---|
| Framework | Next.js 16.x (App Router only) + React 19.x + TypeScript (`strict: true`), client-side rendered, both apps (spec names Next.js for the dashboard) |
| Monorepo | pnpm workspaces: `apps/tenant`, `apps/admin`, `packages/ui`, `packages/contract` |
| Styling | Tailwind CSS v4, CSS-first config (`@import "tailwindcss"`), driven by the CSS variables in §4 |
| Accessible primitives | Radix UI (dialog, sheet, select, tabs, toast) |
| Icons | Lucide, every icon button has a text label or `aria-label` |
| Data | TanStack Query; generated TypeScript client from `openapi.yaml` |
| Forms | React Hook Form + Zod |
| Tables / charts | TanStack Table / Recharts |
| Offline | Dexie (IndexedDB) |
| i18n | i18next with ICU plurals; all strings in resource files from day one, English first |
| Mocks | MSW (Mock Service Worker) |
| Tests | Vitest + Testing Library; Playwright + axe for viewport and accessibility checks |

### Version and conflict rules
Checked on 12 Dec 2026: Next.js 16.x is the Active LTS line (15.x is Maintenance), React 19.2 ships with it, and Tailwind is on v4. Exact numbers change weekly, so the agent fixes them like this:

| Item | Rule |
|---|---|
| Node.js | Newest **even-numbered Active LTS** line (24.x or 26.x; confirm on nodejs.org). Never an odd, Current or Alpha line. Write it in `.nvmrc` and `engines` |
| Package manager | **pnpm only**, pinned in the `packageManager` field (corepack). Commit `pnpm-lock.yaml`. No npm or yarn lockfiles |
| Next.js / React | Next.js 16.x with the React 19.x it requires. App Router only, no Pages Router |
| TypeScript | Latest stable, `strict: true` |
| Tailwind | v4 syntax only. No v3-style `tailwind.config.js` |
| Every other package | Latest stable **at scaffold time**, then frozen |

**Scaffold procedure**
1. For each package, look up the current stable version from the registry (`pnpm view <pkg> version`). Do not trust memory.
2. Install that exact version. Set `save-exact=true` in `.npmrc` so `package.json` has no `^` or `~`.
3. Record package, exact version and date in `docs/ui-decisions.md`. Commit the lockfile.
4. After that, only patch and security bumps. **No major upgrade without Joshua's OK.**
5. Install must show **zero peer-dependency warnings**. Never use `--force` or `--legacy-peer-deps`. If versions conflict, stop and ask.
6. When unsure of an API, read the docs for the **installed** version (check `node_modules/<pkg>/package.json`), not memory.

**Common mistakes from outdated knowledge. Avoid:**
- Next.js 16: `params` and `searchParams` are async. Do not use Pages Router patterns.
- React 19: `ref` is a normal prop (no `forwardRef` needed).
- Tailwind v4: theme and tokens live in CSS, not a JS config.

**Do not use:** Create React App, Vite (for these apps), Redux, MobX, styled-components or Emotion, MUI, Chakra, Ant Design, Bootstrap, jQuery, Axios (use `fetch` through the generated client), Moment.js (use `Intl`), and Firebase or Supabase SDKs in the frontend. The UI talks **only** to our API.

**Service worker:** follow Next.js's official PWA guide (hand-written `public/sw.js`, Workbox modules if needed). Use Serwist only if its current release officially supports Next.js 16's default bundler. Verify first and log it.

**Substitution rule:** if a listed library cannot do the job, stop, write the problem in `docs/ui-questions.md`, and wait. Never swap it silently.

Every new dependency is written in `docs/ui-decisions.md` with a one-line reason.

## 8. Shared components (`packages/ui`)
Build once, reuse everywhere, and show each on a dev-only `/dev/components` page in light and dark.
AppShell (bottom bar and left rail), TopBar, Button (primary, secondary, ghost, danger, pill with arrow), IconButton, StatusPill, Chip/FilterChips, Card, StatTile, SegmentedProgress, Input, PhoneInput, Select, DatePicker, TimePicker, Textarea, Sheet/Dialog (one component that is a bottom sheet on compact and a dialog on wide screens), Toast, Banner (trial, past due, suspended, limit warning, offline), EmptyState, Skeleton, ErrorState, DayStrip, StatusStepper, Avatar (initials), WhatsAppButton, MessageComposer, DataTable (becomes stacked cards under 768 px), ConfirmDialog (states counts), SyncStatusLine (Synced / Syncing / Offline with N changes waiting), UsageBar (warns at 80%).

## 9. Tenant app screens
Every screen needs: loading skeleton, empty state, error state, offline state, forbidden state (role), dark mode, and all widths.

| Route | Source | Must contain |
|---|---|---|
| `/signin` | C1 | Mobile number or email, Send OTP, 6-digit entry, resend countdown, "14-day trial, no card needed". Desktop: split layout (brand panel + form) |
| `/setup` | C2 | Business name, type picker (Mobile repair, Clinic/hospital, Beauty parlour, Other), WhatsApp number, address, Continue, "Your workspaces" list |
| `/tenants` | §2 | Workspace picker after login for users in several tenants |
| `/today` | A1 | Shop name and date, **+ Appointment** and **+ Card**, 4 counters (today with done, reminders due tomorrow, open cards with ready, balance due), three lists (today's schedule, tomorrow's reminders, ready for pickup), each row with its WhatsApp button, sample-data offer when empty, sync line, lifecycle banners |
| `/bookings` | A2 | 7-day strip with counts, prev/next/Today, status chips (All, Booked, Confirmed, Done, Cancelled, No-show), rows with time, customer, service, practitioner, status pill, one-tap WhatsApp action by status (Confirm, Message, Send reminder, Say thanks) and **Done** on or after the day |
| New / edit appointment | A3 | Customer (with inline create), service (preset suggestions + free text), date, time, practitioner, expected charge, status, notes. Double-booking warning that still lets the user save |
| `/customers` | A4 | Search by name or number, rows with initials avatar, number, visit count, card count, last visit, WhatsApp button; **+ New customer**. Detail page (not in PDF, propose): edit, appointment and card history, delete with confirmation stating the count |
| `/cards` | A5 | Search (card no., name, item), status chips from the preset, rows with number, customer, item, issue, balance, due date, overdue pill, warranty days or visits, segmented progress |
| Card detail | A6 | One-tap status stepper, Total / Advance / Balance tiles, visits stepper (never above total), add payment, **WhatsApp composer**, edit details, history timeline, delete |
| `/shop` | A7 | Shop name, business type, country code, shop phone, address, WhatsApp app (WhatsApp / Business), 4 template editors with placeholder chips and reset to default, sample data, data export, install app, notification settings |
| `/team` | C4 | Members with role pills, invite, notification settings (digest on/off, digest hour, assigned to me) |
| `/billing` | C3 | Plan and trial countdown, usage bars against limits, choose plan (opens the gateway's hosted page), invoices, customer-portal link |
| `/reports` | §3.6 | Appointments per day and per practitioner, no-show rate, cards opened/closed, revenue from closed cards, outstanding balances, date range, **CSV export** |

**WhatsApp composer rules:** show the filled text, editable before sending; buttons **Open in WhatsApp** and **Copy text**; helper line "WhatsApp opens with the message ready. Press send there." Label history as **"Reminder opened" / "Message opened", never "sent".** Placeholders: `{name} {shop} {shop_phone} {service} {date} {time} {staff} {card} {item} {status} {amount} {balance} {due}`. Never put health details in messages. Use a generic chat icon, not WhatsApp logo art, unless the product owner approves.

## 10. Master dashboard screens (platform staff only)
Own domain, own session, never shares tokens with the tenant app. Designed for 1280 px and wider; sidebar collapses below 1024 px; below 768 px tables become stacked cards so staff can still use it on a phone.

Sidebar (dark `#0D1511`): Overview, Tenants, Plans & pricing, Billing, Support, Audit log, Platform users, Settings. Extra modules from spec §4 go inside existing items: **Usage** inside Overview and Tenant detail, **Business types, Feature flags, Announcements** as tabs inside Settings.

| Screen | Source | Must contain |
|---|---|---|
| Staff login + MFA | §11 | Email/password, TOTP step (mandatory for staff) |
| Overview | D1 | Active tenants, on trial, MRR, past due, new tenants per week chart, plan mix, "needs attention" list, churn, failed payments, top tenants, date-range filter |
| Tenants | D2 | Search by name, owner email, phone, plan, status; filters; columns business, type, plan, status, appointments/month, users, created; Export CSV; cursor pagination |
| Tenant detail | D3 | Subscription, usage bars, owner, support notes; actions **Extend trial, Change plan, Impersonate (read-only), Suspend, Reactivate**; tabs for activity, users, invoices, notes, audit trail; soft delete (30-day restore); export tenant data |
| Plans & pricing | D4 | Plan cards with price (blank until the owner sets it), editable limits, feature switches, trial length; "applies to new subscribers" note |
| Billing | §4 | Subscriptions, invoices, payments, refunds, coupons, credit notes, manual invoice and offline payment, webhook failures with replay |
| Support | §4 | Impersonation, reset user access, internal notes, announcements |
| Audit log | §4 | Who, what, when, IP; filter by actor, tenant, date |
| Platform users | §2 | Invite, roles (super admin, support, finance), MFA status |
| Settings | §4 | Business types manager, feature flags, announcements |

Impersonation must show a persistent banner with a **30-minute countdown**, a **"read-only"** label, a required reason field, and an exit button. Roles hide menu items, but the server still enforces them.

## 11. Business-type presets in the UI
Never hardcode labels. Read the preset from `/me`:
`{ key, practitioner_label, card_label, item_label, issue_label, search_hint, services[], card_statuses[5], has_visits, has_warranty, default_templates, card_prefix }`
- Internal status keys are fixed: `new, working, waiting, ready, closed`. Only display names change.
- Changing the type changes **labels only**, never stored data.
- `search_hint` and `card_prefix` are not in the spec's `business_types` table yet. Ask Joshua to add them. Mock them meanwhile.
- Seed the mock with the PDF's sample shops (repair, clinic, parlour) so all three presets can be checked.

## 12. Roles in the UI
Single helper `can(role, capability)` used everywhere; capabilities come from the matrix in `AGENTS.md` §6. Hide or disable what a role cannot do, but never rely on that. Handle `403` and `404` from the server gracefully. Practitioners see "own only" records. Where the spec is unclear for practitioners (see `AGENTS.md` §12, items 5 and 6) leave a `TODO` and ask.

## 13. Data layer and offline
- **OpenAPI is the handshake.** `packages/contract/openapi.yaml`. Draft it from spec §7 for every endpoint the screens use and ask Joshua to review. Changes go in their own commit and both sides are told.
- Build MSW mock handlers that match it exactly, including error shape, cursor pagination (`{items, next_cursor}`), `Idempotency-Key`, `If-Match` and `409` conflicts.
- UI code talks to a repository layer, never straight to `fetch`, so the mock, the real API and the offline store can be swapped.
- The client holds **no business rules beyond input checks**. Small display helpers (balance, overdue, template rendering) are allowed because they are needed offline; keep them pure, tested, and equal to the spec formulas: `balance = max(0, total - advance)`, overdue = due date passed and status not `ready`/`closed`.
- Offline (phase 6): local copy of customers, open cards, appointments from 30 days back to 90 days ahead; read local first, refresh in the background; writes go into an ordered queue with idempotency keys; sync on launch, on resume and on a push signal, never polling faster than 60 s. iOS has no background sync, so also sync on every app open. A `409` shows a merge prompt; status/visits/payments are sent as operations, not record overwrites.

## 14. Formatting, language and accessibility rules
- Money: integer paise in data, format with `Intl.NumberFormat` using the tenant locale and currency (India groups as `1,00,000`).
- Phone: show a readable format, store E.164, build `wa.me` links with digits only.
- Time: tenant time zone for display, UTC in transport, DST-safe.
- Plurals: ICU plural rules. **Never** write `${n} cards`.
- Contrast WCAG 2.1 AA in both themes, text scales to 200%, every icon button labelled, correct heading order, focus never trapped, forms announce errors.
- Never write names, phone numbers or message bodies to console or error reports (mask them).

**Prototype bugs that must not return**
1. Search hint lower-cases acronyms ("device and imei"). Use the separate `search_hint` field.
2. Wrong plurals ("1 cards", "Delete with 1 records").
3. Customer meta line ends with a stray separator when there is no visit.
4. WhatsApp button drops below the avatar on narrow phones; it stays at the end of the row.

## 15. Work order
Do these in order. Finish and commit each before the next. Joshua integrates from phase 3 onward.

| Phase | Work | Done when |
|---|---|---|
| 0 Foundation | Monorepo, tokens, fonts, light/dark theme, AppShell (bottom bar <-> rail), routing, i18n, MSW, manifest + basic service worker, `/dev/components` | Shell resizes from 360 to 1440 px without breaking, both themes |
| 1 Components | Everything in §8 | Each component shown in all states, light and dark, keyboard usable |
| 2 Auth and onboarding | `/signin`, `/setup`, `/tenants` | New user reaches Today with sample data on mock API |
| 3 Core flows | Today, Bookings + appointment form, Customers, Cards + detail + WhatsApp composer | Book, confirm by link, create card, change status works for all three presets |
| 4 Management | Shop, Team, Billing, Reports, lifecycle and limit banners | Trial, past due, suspended (read-only) and 80%/100% limit states all visible |
| 5 Master dashboard | Shell, login + MFA, all screens in §10 | Every screen works at 1440, 1024, 768 and 390 px |
| 6 PWA and offline | Install flows, push opt-in, offline queue and status line, conflict prompt, update toast | Works installed on Android, iPhone (home screen) and desktop; offline add then sync demonstrated |
| 7 Hardening | Accessibility pass, Lighthouse, device matrix | No critical accessibility issues; cold start target met |

## 16. Definition of done (every screen)
- Matches the PDF screen's structure and the tokens in §4.
- Works at 360, 390, 412, 768, 1024, 1280, 1440 and 1920 px with no horizontal scroll.
- Light, dark, loading, empty, error, offline, forbidden and role-limited states exist.
- Keyboard-only use works; axe finds no serious issue; text at 200% has no clipping.
- All text is in resource files; money, phone, date and plural formats follow §14.
- Typecheck, lint, unit tests and build pass.
- Playwright screenshots stored for compact, medium and large widths.

Manual matrix before release: Chrome on Android, Safari on iPhone (in a tab **and** installed), Chrome and Edge on Windows, Safari and Chrome on macOS, Firefox on desktop.

## 17. Rules for the agent
- Small commits, one feature per branch. Do not edit backend or `AGENTS.md` business rules; propose changes to Joshua.
- Do not invent business rules or features. Follow the PDF. If something is missing, list it in `docs/ui-questions.md` and use the default in §2.
- Do not add a service, library or paid tool without logging it in `docs/ui-decisions.md`.
- Never hardcode plan limits, prices, business-type labels or role rules that the API provides.
- Finish each phase with a short note in `docs/ui-progress.md`: what was built, what is mocked, what is blocked on backend.
