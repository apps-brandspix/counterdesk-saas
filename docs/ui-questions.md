# UI Questions for Joshua

## F-01: Shop "WhatsApp app" preference on web
- **Context:** `apps/tenant/src/app/shop/page.tsx` saves `settings.whatsapp_app` (`whatsapp` | `whatsapp_business`), but `https://wa.me/...` links do not distinguish between WhatsApp and WhatsApp Business on web.
- **Question:** Should we hide the "WhatsApp app preference" field on web, or implement an Android `intent://` link when `whatsapp_business` is selected?
- **Current default applied:** Hidden on web (`shop/page.tsx`).
