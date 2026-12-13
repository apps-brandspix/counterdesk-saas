# UI Questions for Joshua

## F-01: Shop "WhatsApp app" preference on web
- **Context:** `apps/tenant/src/app/shop/page.tsx` saves `settings.whatsapp_app` (`whatsapp` | `whatsapp_business`), but `https://wa.me/...` links do not distinguish between WhatsApp and WhatsApp Business on web.
- **Question:** Should we hide the "WhatsApp app preference" field on web, or implement an Android `intent://` link when `whatsapp_business` is selected?
- **Current default applied:** Hidden on web (`shop/page.tsx`).

## F-06: Bookings weekly counts endpoint
- **Context:** Fetching a whole week of appointments with `limit=100` + cursor pagination ("Load more") works for normal weeks, but a very busy week (>100 appointments) won't show exact per-day counts in the 7-day strip until all pages are loaded.
- **Question:** Is a dedicated `/api/v1/appointments/counts?from=&to=` endpoint planned, or should we keep weekly fetch + "Load more"?
- **Current default applied:** Fixed Monday-start week query cached per week + cursor "Load more" button.

## F-07: Confirmed appointment WhatsApp template
- **Context:** In Bookings and Today, `booked` rows use `Confirm` (`confirm` template) and `done` rows use `Say thanks` (`thanks` template).
- **Question:** For `confirmed` rows ("Message"), should the default template remain `confirm` or use `reminder` / another template?
- **Current default applied:** `confirm` template.

## F-11: Practitioner customer lookup for New card
- **Context:** `AGENTS.md` §12 item 5 notes that practitioners have `cards.create` but not `customers.view`, so they cannot list/search customers when creating a card.
- **Question:** Should practitioners be granted a minimal customer search/picker capability (or `customers.view`), or should "New card" remain hidden for practitioners?
- **Current default applied:** Removed the raw "Customer UUID" input and hid "New card" when `!canTenant(role, 'customers.view')`.
