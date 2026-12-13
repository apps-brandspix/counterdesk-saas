# AGENTS.md: Counter Desk SaaS

Shared instructions for every coding agent and human on this repo.
Source of truth: `Counter Desk SaaS Developer Specification.pdf` (v1.0, 10 Dec 2026, 22 pages).
This file is a summary. If it disagrees with the PDF, the PDF wins, except for the open conflicts listed at the end.
Section numbers like (§3.3) point into the PDF.

## 1. What we are building
Multi-tenant SaaS for appointment-based businesses (mobile repair shops, clinics, beauty parlours, others).
Core: appointments, customers, service cards, WhatsApp click-to-chat messages.

Three parts, one API:
1. **Tenant app**: Flutter, one codebase for Android, iOS and web.
2. **Master dashboard**: separate web app on its own domain, platform staff only.
3. **REST API**: the only writer to PostgreSQL. All rules, permissions, limits and billing live here.

A *tenant* is one business. A *customer* is a record of that business and never logs in (v1).

## 2. Scope
**v1:** tenant app, team roles, live sync, push reminders to staff, master dashboard, subscription billing.
**Not v1:** WhatsApp Cloud API (Phase 2), customer booking page (Phase 3), inventory, GST invoicing for tenants' own sales, accounting integrations, multi-branch.
(GST invoices for *subscriptions we charge tenants* ARE in v1, §9.)

## 3. Stack (§5)
| Layer | Choice |
|---|---|
| Tenant app | **Proposed PWA: Next.js 16 + React 19 + TypeScript. Frontend stack and exact version rules are in `ui_work_plan.md` §7 and win for all frontend work.** Flutter 3 is the spec's original choice and applies only if the product owner rejects the PWA |
| Master dashboard | Next.js, TypeScript, TanStack Table |
| API | NestJS (TypeScript). *Proposed: spec also allows Django REST. Confirm before scaffolding.* |
| DB | PostgreSQL 15+ with row-level security (RLS) |
| Jobs | Redis + BullMQ (Celery if Django) |
| Auth | Email/phone OTP, 15 min access token, rotating refresh token |
| Push / Pay | Firebase Cloud Messaging / Razorpay (India), Stripe (elsewhere) |
| Contract | OpenAPI 3; generate Dart and TypeScript clients from it |
| Hosting | Docker; local dev with Docker Compose |

Targets: Android 8+, iOS 14+, current Chrome, Edge, Safari, Firefox.

### Proposed layout (not created yet)
```
apps/api      apps/mobile (Flutter)      apps/admin (Next.js)
packages/contract (openapi.yaml)         infra/
```
No build or test commands exist yet. Whoever scaffolds an app adds them to this file.

## 4. Rules that must never be broken
**Tenancy and security**
- Every tenant-owned table has `tenant_id` and an RLS policy. Tenant unique indexes start with `tenant_id`.
- Take the tenant from the access token, never from a request parameter. Set it for RLS before any query.
- Tenant A asking for tenant B's id gets **404**. A test covers every endpoint and runs in CI.
- Check roles on the server. Hiding a button is not enough.
- Never log phone numbers, names or message bodies (mask them). No secrets in code or app bundles.
- Passwords: Argon2id. Lock 15 min after 5 failures. Platform staff need TOTP MFA.
- Never put diagnoses or health details in messages or templates.

**Data**
- UUID primary keys (v7 preferred). Clients may create ids offline.
- Columns: `created_at`, `updated_at`, `deleted_at` (soft delete), `version`.
- Money: integer minor units (paise). **Never floats.**
- Time: store UTC, display in tenant time zone.
- Phone: store E.164 (`+919876543210`), unique per tenant among non-deleted customers.

**API (§7)**
- `/api/v1` for tenants, `/admin/v1` for the dashboard. Separate tokens and sessions.
- Cursor pagination: `?limit&cursor` returns `{items, next_cursor}`.
- Creates accept `Idempotency-Key`. Updates send `If-Match: <version>`; stale gives 409 with the current record.
- Errors: `{"error":{"code","message","fields"}}`.
- Rate limits: 120/min per user; 10/min on OTP and login.
- Card status, visits and payments are **operations** (POST deltas), never whole-record overwrites.

## 5. Business rules
**Appointments:** Booked, Confirmed, Done, Cancelled, No-show. Same date + time + practitioner = warn, still allow save. Changing date/time clears "reminder opened".

**Service cards**
- Number = tenant prefix + sequence (`RC-1001`), allocated in one atomic `UPDATE ... RETURNING`.
- `balance = max(0, total - advance)`.
- Overdue = due date passed AND status not `ready`/`closed`.
- `visits_used <= visits_total`. Changing status clears "message opened".
- Internal status keys are fixed: `new, working, waiting, ready, closed`. Only display names differ.
- Every status change, payment, visit and note writes a `card_events` row.

**Business presets (§3.7)** live in the DB. Do not hardcode labels.
| Type | Staff label | Card | Statuses (new → closed) | Extra |
|---|---|---|---|---|
| Mobile repair | Technician | Repair card | Received, Diagnosing, Awaiting parts, Ready for pickup, Delivered | warranty days |
| Clinic | Doctor | Patient card | Registered, In consultation, Tests pending, Report ready, Completed | visits |
| Parlour | Stylist | Service card | Booked, In service, Payment due, Next visit due, Completed | visits |
| Other | Staff | Service card | New, In progress, On hold, Ready, Closed | warranty days |

**WhatsApp v1 (§3.4, §8)**
- Link: `https://wa.me/<number>?text=<encoded>`. Number: digits only, drop leading `00`, add country code to 10-digit numbers.
- Templates: confirm, reminder, status, thanks.
- Placeholders: `{name} {shop} {shop_phone} {service} {date} {time} {staff} {card} {item} {status} {amount} {balance} {due}`.
- Label it **"opened"**, never "sent". Log each open in `message_log`.
- Render on server and client with identical rules, behind a `MessagingProvider` interface (Phase 2 plugs in).

**Tenant lifecycle (§4):** trial (14 days, no card) → active → past_due (7 days of retries, full access) → suspended (read-only) / cancelled (read-only to period end, delete 30 days later). State changes from verified gateway webhooks (idempotent by event id), or staff actions in the dashboard.

**Limits (§9):** limits are data, not code. Warn at 80%, block only *new* records at 100%. Never block reading, editing, Today or export.

## 6. Roles
| Capability | Owner | Manager | Staff | Practitioner |
|---|---|---|---|---|
| Billing | yes | no | no | no |
| Team, settings, templates | yes | yes | no | no |
| See appointments | all | all | all | own |
| Create/edit appointments | yes | yes | yes | own |
| Create/edit customers | yes | yes | yes | no |
| Create cards | yes | yes | yes | yes |
| Change card status | yes | yes | yes | own |
| Delete records | yes | yes | no | no |
| Reports, CSV | yes | yes | no | no |

Platform roles: `super_admin` (all), `support` (view, read-only impersonation 30 min with reason, notes), `finance` (subscriptions, invoices, refunds, coupons). Every admin action goes to `audit_log`.

## 7. Tables (§6)
Platform: `tenants, plans, subscriptions, invoices, business_types, platform_users, feature_flags, audit_log, announcements`
Tenant: `users` (global), `memberships, customers, appointments, service_cards, card_events, message_log, message_templates, number_sequences, devices`

## 8. Offline and sync (§10)
- Local SQLite: all customers, open cards, appointments from -30 to +90 days. Read local first.
- Offline writes queue in order with idempotency keys. Show Synced / Syncing / Offline (N waiting).
- `GET /sync?cursor=` on launch, resume and push/WebSocket signal. Poll no faster than 60 s.
- Acceptance needs changes visible on other devices within 10 s, so a push/WebSocket signal is required.
- Web is online-only in v1.

## 9. UI (Part 2)
- Accent `#0E7A58`; background `#F2F5F3` light, `#0D1511` dark. Dark mode required.
- Fonts: Bricolage Grotesque (headings), Inter (body), JetBrains Mono (numbers/codes).
- Tabs: Today, Bookings, Customers, Cards, Shop. Bottom bar under 900 px, left rail from 900 px.
- Touch targets 48 dp, text scales to 200%, WCAG 2.1 AA. All strings in ARB files.
- **Fix these prototype bugs:** "IMEI" lower-cased in search hint; bad plurals ("1 cards"); trailing "·" in customer meta line; WhatsApp button wrapping on narrow phones.

## 10. Build order
0. OpenAPI contract, DB schema, Docker Compose, CI
1. Auth, tenants, memberships, RLS + cross-tenant tests
2. Customers, appointments, cards, templates, Today
3. Flutter app (online first), then offline queue and sync
4. Master dashboard, plans, billing, limits
5. Reports, push digest, hardening

## 11. How agents work here
- Read this file, then the relevant PDF section, before coding.
- One small task per branch. Do not let two agents edit the same module at once.
- Change the OpenAPI contract and DB migration first, then the code. Migrations are reversible.
- New endpoint = role tests + cross-tenant test.
- Do not add out-of-scope features. Do not guess on section 12: ask Joshua.

## 12. Open conflicts and gaps (confirm with sir)
| # | Problem | Working default |
|---|---|---|
| 1 | Plan limits differ: §9 says Starter 2 users/300 appts/200 cards, Growth 6/1500/1000, Pro 20 users. UI (C3, D4) says 1/100/100, 5/500/300, Pro unlimited users | Seed §9 values; keep editable |
| 2 | "Public API" / "API access" for Pro appears only in the UI | Do not build |
| 3 | Digest time: §8 says 18:00, UI C4 shows a 9:00 AM morning digest | 18:00, user-configurable |
| 4 | Card prefix has no field in `tenants` or `business_types` | Add `card_prefix` |
| 5 | Practitioner can create cards but cannot create or list customers | Blocked: ask |
| 6 | Practitioner has no access to Today (`/dashboard/today`) or message endpoints, but uses the app | Blocked: ask |
| 7 | `/sync` is open to all roles | Filter results by role |
| 8 | Phone format: §3.2 "digits only" vs §6 E.164 | E.164 in DB, strip `+` for wa.me |
| 9 | Parlour "Next visit due" maps to `ready`, so it counts as ready for pickup | Ask |
| 10 | The two reference prototypes are not in this repo | Get them from sir |

Product questions from §13: launch countries, data location, languages, multi-branch, prices and free tier, brand/domains/store accounts, reseller role, strict clinic setup.
