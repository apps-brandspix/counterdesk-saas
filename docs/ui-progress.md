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
