# Sol Estudio HAB Bot

WhatsApp bot for room rental management at "Sol Estudio HAB" (Villavicencio, Colombia). Uses the Meta WhatsApp Business Cloud API. The bot only handles new conversations and lead follow-up (room browsing, pricing, lead capture) — it does not send resident reminders.

## Project structure

- `index.js` — Express server, webhook handlers.
- `handlers/menu.js` — Conversational menu logic and lead capture.
- `middleware/verifyMetaSignature.js` — Validates the Meta webhook signature (X-Hub-Signature-256).
- `middleware/auth.js` — API key check for the admin API.
- `middleware/rateLimit.js` — In-memory per-IP rate limiting.
- `services/whatsapp.js` — WhatsApp message sending via Graph API.
- `services/sheets.js` — Google Sheets reader for rooms and prices.
- `services/estado.js` — Conversation state persistence on disk.
- `services/email.js` — SMTP email transport (no-op if not configured).
- `routes/api.js` — Admin API consumed by the Angular panel (`admin-panel/`).

## Main flow

1. `index.js` starts an Express server on the configured port.
2. `GET /webhook` validates the Meta webhook with `VERIFY_TOKEN`.
3. `POST /webhook` validates the request signature (`APP_SECRET`), then forwards messages to `handlers/menu.js`.
4. `handleMessage(from, text)` interprets user input and routes through the state machine.
5. When a lead completes all 5 fields, the admin is notified via WhatsApp and email.

## Environment variables

See `.env.example` for a full list. Required vars:
- `PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`, `VERIFY_TOKEN`
- `SHEET_ID`, `NUMERO_ENRIQUE`

Security vars (see "Security" below):
- `APP_SECRET`, `ADMIN_API_KEY`

## How to run

```bash
npm install
npm start
```

## Testing

```bash
npm test
```

## Security

- **Webhook signature**: `POST /webhook` requires `APP_SECRET` (from Meta for Developers > your app > Basic Settings) to validate `X-Hub-Signature-256`. Without it, the signature check is skipped and a warning is logged on startup.
- **Admin API auth**: `/api/leads`, `/api/habitaciones`, and `/api/stats` require an `x-api-key` header matching `ADMIN_API_KEY`. `/api/health` stays public. The Angular panel sends this header automatically via an HTTP interceptor (`admin-panel/src/app/core/interceptors/api-key.interceptor.ts`) — its value must match the backend's `ADMIN_API_KEY`.
- **Rate limiting**: in-memory per-IP limits on `/webhook` (120 req/min) and `/api/*` (60 req/min).

## Key notes

- Conversation state is persisted to `data/estado.json` on every mutation (atomic writes).
- `services/sheets.js` reads public Google Sheets via the gviz JSON endpoint (no API key).
- Menus are sent as native WhatsApp interactive messages (`services/whatsapp.js`: `sendButtons` for ≤3 options, `sendList` for more) instead of plain numbered text. Tapping a button/list row sends back its `id` (e.g. `'1'`, `'7'`, `'0'`), which `index.js` extracts from `message.interactive.button_reply`/`list_reply` and feeds into `handleMessage` exactly like typed text — so the existing digit-based routing in `handlers/menu.js` didn't need to change. Users can still type the number manually as a fallback.
- Explicit greetings (`hola`, `menu`, ...) reset to the main menu at any point in an active conversation; generic intent phrases (`quiero`, `busco`, `precio`, ...) only do so on first contact, so they don't derail an in-progress flow.
- The `presupuesto` (budget) field in lead capture only accepts numeric input, like the email field.

## API

- `GET /webhook` — Meta webhook verification
- `POST /webhook` — Inbound WhatsApp messages (signature-verified)
- `GET /api/health` — Public health check
- `GET /api/habitaciones` — Rooms with prices (requires `x-api-key`)
- `GET /api/leads` / `GET /api/leads/:numero` — Leads (requires `x-api-key`)
- `GET /api/stats` — Aggregate stats (requires `x-api-key`)
