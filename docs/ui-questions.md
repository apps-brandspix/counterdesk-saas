# UI Questions for Joshua

## F-01: Shop "WhatsApp app" preference on web
- **Context:** `apps/tenant/src/app/shop/page.tsx` saves `settings.whatsapp_app` (`whatsapp` | `whatsapp_business`), but `https://wa.me/...` links do not distinguish between WhatsApp and WhatsApp Business on web.
- **Question:** Should we hide the "WhatsApp app preference" field on web, or implement an Android `intent://` link when `whatsapp_business` is selected?
- **Current default applied:** Hidden on web (`shop/page.tsx`).

## F-06: Bookings weekly counts endpoint
- **Context:** Fetching a whole week of appointments with `limit=100` + cursor pagination ("Load more") works for normal weeks, but a very busy week (>100 appointments) won't show exact per-day counts in the 7-day strip until all pages are loaded.
- **Question:** Is a dedicated `/api/v1/appointments/counts?from=&to=` endpoint planned, or should we keep weekly fetch + "Load more"?
- **Current default applied:** Fixed Monday-start week query cached per week + cursor "Load more" button.
