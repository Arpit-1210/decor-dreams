# Decor Dreams

Staff app for a louver, marble sheet and gypsum godown. Search a design by its order photo and see the boxes available in each rack.

- Vite and plain JavaScript, Supabase, Render static site
- Database: run `sql/setup.sql`, then `sql/billing.sql`, once in the Supabase SQL Editor. All names start with `dd_`.
- Environment: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (see `.env.example`)
- `npm install`, `npm run dev`, `npm run build`

## Share button
`public/manifest.webmanifest` registers the app in Android's Share menu and `public/sw.js` receives the photo. The site must be installed on the phone from Chrome.

## WhatsApp bot
Edge function `supabase/functions/decor-whatsapp` (deploy with JWT checking off: it checks Meta's signature itself). Secrets, set in Supabase under Edge Functions, Secrets:

| Name | From |
|---|---|
| `WA_TOKEN` | Permanent token of a system user in Meta Business |
| `WA_PHONE_ID` | WhatsApp, API Setup, Phone number ID |
| `WA_APP_SECRET` | App settings, Basic, App secret |
| `WA_VERIFY_TOKEN` | Any long random text, repeated in Meta's webhook form |

Webhook URL: `https://<project>.supabase.co/functions/v1/decor-whatsapp`, field `messages`. Only numbers added in the app's Settings get replies.

`match.js` in that folder is the photo matching used by both the website and the bot. If its fingerprint changes, all catalogue photos must be added again.
