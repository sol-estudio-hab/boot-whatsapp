# AGENTS.md — Permanent context for AI assistants

## Project goal

WhatsApp bot (Node.js + Express) for **Sol Estudio HAB**, a student room rental company in Villavicencio, Colombia.

The bot only handles **new conversations and lead follow-up** — it does not send resident reminders (trash/common areas). That functionality was removed; do not reintroduce it unless explicitly asked.

The bot:
1. Receives inbound messages via the **WhatsApp Business Cloud API** (Meta) webhook, with signature validation (`APP_SECRET`).
2. Runs a **conversational menu** navigated with native WhatsApp interactive buttons/lists (digit IDs `1`–`7`/`0`/`8`, typing the number still works as a fallback).
3. Queries **public Google Sheets** to list rooms, show prices, and display rates by stay duration.
4. Captures **leads** (name, email, university, budget, entry date) for interested clients and notifies the admin via WhatsApp and email. Email and budget fields are validated (budget must be numeric).
5. **Automatic reactivation** of cold leads (23–24h without activity, before the 24h WhatsApp free-form window closes).
6. Exposes an **admin API** (`routes/api.js`, protected by `ADMIN_API_KEY`) consumed by the Angular panel in `admin-panel/`.

---

## Architecture

### Inbound message flow

```
WhatsApp User
  │  (text)
  ▼
Meta WhatsApp Business Cloud API
  │  (webhook POST)
  ▼
POST /webhook (index.js)
  │ 1. Respond 200 immediately
  │ 2. Deduplicate by message.id (Set, max 1000)
  │ 3. Extract `from` and `text`
  │    text = message.interactive.button_reply/list_reply.id (tapped a button/row)
  │           OR message.text.body (typed text)
  │ 4. Call: handleMessage(from, text).catch(...)
  ▼
handlers/menu.js :: handleMessage(from, text)
  │
  ├── services/estado.js :: getState(number)
  │     Loads/creates state from data/estado.json
  │
  ├── State machine router (by step):
  │     start → main menu
  │     secondary_menu → info submenu
  │     viewing_rooms → room card navigation
  │     decision_process → ask if they want to apply
  │     lead_name/lead_email/lead_university/lead_budget/lead_date → capture
  │     completed/reactivated → terminal states
  │
  ├── services/sheets.js :: getRooms(), getPrices()
  │     Google Sheets via public gviz endpoint (no API key)
  │
  └── services/whatsapp.js
        sendMessage(to, text)                                    → plain text
        sendButtons(to, bodyText, buttons)   (≤3 options)         → reply buttons
        sendList(to, bodyText, label, sectionTitle, rows) (≤10)   → interactive list
        All POST to Graph API v18.0; button/row `id`s are the same digit
        strings ('1'..'7', '0', '8') the state machine already expects.
```

### Admin notification flow

```
Lead completes all 5 fields → notifyAdmin(data, leadNumber)
  ├── sendMessage(ADMIN_NUMBER, formatted lead card)
  │     Includes wa.me link for direct contact
  └── sendEmail({ to: ADMIN_EMAIL, subject, text })
        No-op if SMTP is not configured
```

### Scheduled tasks

| When activated | What runs | Interval | Location |
|---|---|---|---|
| When `handlers/menu.js` loads (startup) | `reactivateColdLeads` | Every 60 min | `menu.js` |

**Reactivation**: leads with >= 23h since `lastMessage`, whose `step` is not `completed` or `reactivated`. Sends `TEMPLATE_REACTIVACION` template (or plain text if not configured).

There is no resident scheduler. `handlers/residentes.js` and the `/residentes/basura` / `/residentes/areas` endpoints were removed — the bot is scoped to new conversations and lead follow-up only.

### State persistence

Each number has an object in `data/estado.json`. Written to disk on every mutation using atomic write (`.tmp` + `renameSync`).

```json
{
  "573132391951": {
    "step": "secondary_menu",
    "data": { "name": "Luis", "email": "l@x.co" },
    "lastMessage": "2026-06-10T00:47:32.178Z",
    "welcomeSent": true,
    "lastWelcome": "2026-06-10T00:40:22.524Z"
  }
}
```

---

## Technologies

| Component | Version/Value |
|---|---|
| Node.js | 18+ (CommonJS) |
| express | ^4.18.0 |
| axios | ^1.0.0 |
| nodemailer | ^6.9.0 |
| dotenv | ^16.0.0 |
| Graph API | v18.0 (default, configurable via `GRAPH_API_VERSION`) |
| WhatsApp API | Cloud API (Meta) |
| Google Sheets | gviz public endpoint (`/gviz/tq?tqx=out:json`) |
| Tests | `node:test` (built-in, no external dependencies) |
| No linter | No ESLint, Prettier, or TypeScript |
| No database | Flat JSON file (`data/estado.json`) |
| Security | Hand-rolled (no new deps): webhook HMAC check, API key middleware, in-memory rate limiter — see `middleware/` |
| Admin panel | Angular (standalone components, signals, `httpResource`) in `admin-panel/` |

---

## Folder structure

```
bot-habitaciones/
├── index.js                    # Entry point: Express, webhooks, admin API mount
├── handlers/
│   └── menu.js                 # Conversational state machine + lead capture
├── middleware/
│   ├── verifyMetaSignature.js  # HMAC validation of X-Hub-Signature-256
│   ├── auth.js                 # x-api-key check for /api/*
│   └── rateLimit.js            # In-memory per-IP rate limiter
├── routes/
│   └── api.js                  # Admin API (rooms/leads/stats) for admin-panel/
├── services/
│   ├── estado.js               # Disk state persistence
│   ├── sheets.js               # Public Google Sheets reader
│   ├── whatsapp.js             # Graph API client (sendMessage, sendTemplate)
│   └── email.js                # SMTP client (NEVER invoked from active flows)
├── admin-panel/                # Angular admin panel (dashboard, leads, rooms)
├── tests/
│   └── sheets.test.js          # Unit tests for price mapping and room cards
├── data/
│   ├── estado.json             # Persistent state (gitignored)
│   └── estado.json.tmp         # Temp file for atomic writes (gitignored)
├── .env                        # Environment variables (gitignored)
├── .env.example                # Environment variable template
├── .gitignore
├── AGENTS.md                   # This file
├── CLAUDE.md                   # Previous guide for Claude Code
├── README.md                   # General documentation
├── guia-bot-whatsapp.md        # Meta setup guide
└── package.json
```

There is no `handlers/residentes.js` anymore — it was removed along with the `/residentes/*` endpoints and the resident scheduler. Do not recreate this feature unless explicitly asked.

---

## Code conventions

### Naming
- **Variables/functions**: `camelCase` (`handleMessage`, `sendMainMenu`, `getState`)
- **Constants**: `UPPER_SNAKE_CASE` (`ADMIN_NUMBER`, `PHONE_NUMBER_ID`)
- **Files**: `snake_case` (`menu.js`, `sheets.js`, `whatsapp.js`)
- **State steps**: `snake_case` (`lead_name`, `viewing_rooms`, `decision_process`)

### Format
- No ESLint or Prettier. Do not add these tools without asking.
- Sections separated with emoji comments: `// ─── MAIN MENU ───`
- Multiple `require`s aligned with destructuring.
- User strings with emoji.

### Patterns
- **CommonJS** (`require` / `module.exports`). Do not migrate to ESM.
- **async/await** throughout. No callbacks except `setTimeout`/`setInterval`.
- Helper `delay(ms)` for pauses between messages (300ms between texts, 1000ms in reactivation).
- Atomic writes with `.tmp` + `renameSync`.
- Services return safe values (boolean, empty array) instead of throwing.

### Error handling
- No custom error classes.
- No centralized error handler.
- `catch()` on async handlers in `index.js`.
- WhatsApp API distinguishes code 131047/131026 (24h window closed) vs generic.
- Sheets returns `[]` silently on failure.
- Email is no-op if SMTP is not configured.
- Corrupt state recovers as `{}`.

### What NOT to do
- No TypeScript.
- No ESLint/Prettier.
- No ESM migration (`import`/`export`).
- No real database.
- No exposing `.env`.
- No modifying `services/email.js` unless explicitly asked (it's unused).

---

## Development flow

### How to add new functionality (e.g., a new state machine step)

1. **Define the step** — add the string in `handlers/menu.js` (e.g., `'new_step'`).
2. **Add the branch** — inside `handleMessage(from, text)`, before the reset words block or in the switch as appropriate.
3. **If it needs persistent data** — store it in `state.data` before changing the step with `setState(number, 'new_step', state.data)`.
4. **If it shows options to the user** — the response must include numeric options for the next step.
5. **Manual test** — run `cloudflared tunnel --url http://localhost:3000`, point Meta's webhook to it, send a message from a real number.
6. **Run existing tests** — `npm test`. Do not break the sheets tests.

### How to modify the main menu
- Section `// ─── MAIN MENU ───` in `menu.js`, switch on `input`.
- The `default` case is wrapped in braces (`default: { ... }`) and every case `return`s — no fall-through. (An older version of this doc described a fall-through bug here; it no longer applies. Still double-check indentation when editing.)

### Resident reminders — removed
- `handlers/residentes.js` and the `/residentes/basura` / `/residentes/areas` endpoints were deliberately removed. The bot's scope is new conversations + lead follow-up only. Do not add a scheduler for resident messaging unless explicitly asked.

---

## Mandatory rules (the agent must NEVER violate these)

1. **No ESM migration**. Code uses `require`/`module.exports`. Do not touch.
2. **No TypeScript**. Do not change the language signature.
3. **No linter/formatter**. No ESLint or Prettier. Do not install them.
4. **No `.env` exposure**. Do not read, print, or commit it.
5. **`.env` contains real credentials**. Do not modify unless asked.
6. **Do not delete `data/estado.json`**. It's runtime state.
7. **Do not modify `handlers/menu_fixed.js`** — the file does not exist; if it appears, it's not imported, do not touch.
8. **Do not touch `services/email.js` unless explicitly asked** — not invoked from any active flow.
9. **Always respond 200 first in POST /webhook** — Meta retries if it doesn't get 200 quickly.
10. **Do not change module load order in `index.js`** — `dotenv` must load first.
11. **Always use emoji at the start of logs** (❌ error, ⚠️ warning, ✅ success, 📩 message, ↩️ duplicate, etc.).
12. **Maintain the state machine**: `step` is the sole driver of the flow. Do not add parallel flags.
13. **No cron or external scheduling libraries** — `setInterval` is sufficient.
14. **No database or ORM** — the flat JSON file on disk is deliberate.
15. **Do not weaken or bypass the security middleware** (`middleware/verifyMetaSignature.js`, `middleware/auth.js`, `middleware/rateLimit.js`) without being explicitly asked. Do not reintroduce `handlers/residentes.js` or the `/residentes/*` endpoints — that feature was intentionally removed.

---

## Critical dependencies

| Dependency | Depends on | Notes |
|---|---|---|
| `index.js` | `handlers/menu.js` (`handleMessage`) | Webhook → handler |
| `index.js` | `middleware/verifyMetaSignature.js` | Applied to `POST /webhook` |
| `index.js` | `middleware/rateLimit.js` | Applied to `/webhook` and `/api` |
| `index.js` | `routes/api.js` | Mounted at `/api` |
| `routes/api.js` | `middleware/auth.js` | API key check on all routes except `/api/health` |
| `handlers/menu.js` | `services/estado.js` | Per-number state |
| `handlers/menu.js` | `services/sheets.js` | Rooms and prices |
| `handlers/menu.js` | `services/whatsapp.js` | Message sending |
| `handlers/menu.js` | `services/email.js` (import, not used) | Email is real no-op |
| `services/sheets.js` | Google Sheets **public** | No API key |
| `services/whatsapp.js` | Meta Graph API + `.env` | Token + Phone Number ID |
| `services/estado.js` | `data/estado.json` on disk | Writes on every mutation |
| `services/email.js` | `nodemailer` + SMTP in `.env` | No-op if not configured |

### Safe load order
1. `dotenv.config()` in `index.js`
2. `express.json()` with `verify` callback (captures `req.rawBody` for signature check)
3. Service modules (`estado.js`, `sheets.js`, `whatsapp.js`, `email.js`)
4. Handlers (`menu.js`)
5. Express app + middleware + routes
6. `app.listen()`

---

## Environment variables

### Required (bot won't work without these)

| Variable | Where used | Purpose |
|---|---|---|
| `PHONE_NUMBER_ID` | `whatsapp.js:3` | Meta phone number ID |
| `WHATSAPP_TOKEN` | `whatsapp.js:4` | Bearer token for Graph API |
| `VERIFY_TOKEN` | `index.js` | String for webhook verification (GET handshake) |
| `SHEET_ID` | `sheets.js:6` | Google Sheet ID with `Habitaciones` tab |
| `NUMERO_ENRIQUE` | `menu.js:10` | Admin WhatsApp number (lead notifications) |

### Security (should be set in any real deployment)

| Variable | Default | Where used | Purpose |
|---|---|---|---|
| `APP_SECRET` | — | `middleware/verifyMetaSignature.js` | Meta App Secret; validates `X-Hub-Signature-256` on `POST /webhook`. If unset, signature check is skipped (warns on startup). |
| `ADMIN_API_KEY` | — | `middleware/auth.js` | Shared secret required in `x-api-key` header for `/api/*` (except `/api/health`). If unset, those routes are open (warns on startup). Must match `apiKey` in `admin-panel/src/environments/*.ts`. |

### Optional but important

| Variable | Default | Where used | Purpose |
|---|---|---|---|
| `PORT` | `3000` | `index.js` | Express server port |
| `GRAPH_API_VERSION` | `v18.0` | `whatsapp.js:5` | Graph API version |
| `PRICE_SHEET_ID` | — | `sheets.js:7` | Sheet ID with `Precios` tab |
| `EMAIL_ENRIQUE` | — | `menu.js:11` | Admin email for notifications |
| `TEMPLATE_REACTIVACION` | — | `menu.js` | Meta template name for cold-lead reactivation |
| `TEMPLATE_LANG` | `es` | `menu.js` | Template language code |
| `SMTP_HOST` | — | `email.js:3` | SMTP server |
| `SMTP_PORT` | — | `email.js:4` | SMTP port |
| `SMTP_USER` | — | `email.js:5` | SMTP username |
| `SMTP_PASS` | — | `email.js:6` | SMTP password |
| `SMTP_SECURE` | `false` | `email.js:7` | TLS for SMTP |

### Exact file references for each variable
- `PHONE_NUMBER_ID`: `services/whatsapp.js:3`
- `WHATSAPP_TOKEN`: `services/whatsapp.js:4`
- `GRAPH_API_VERSION`: `services/whatsapp.js:5`
- `VERIFY_TOKEN`: `index.js`
- `APP_SECRET`: `middleware/verifyMetaSignature.js`
- `ADMIN_API_KEY`: `middleware/auth.js`
- `PORT`: `index.js`
- `SHEET_ID`: `services/sheets.js:6`
- `PRICE_SHEET_ID`: `services/sheets.js:7`
- `NUMERO_ENRIQUE`: `handlers/menu.js:10`
- `EMAIL_ENRIQUE`: `handlers/menu.js:11`
- `TEMPLATE_REACTIVACION`: `handlers/menu.js`
- `TEMPLATE_LANG`: `handlers/menu.js`
- `SMTP_*`: `services/email.js:3-7`

---

## Database

No database. Persistence is a flat JSON file:

**`data/estado.json`** (gitignored, auto-regenerates if deleted)

```json
{
  "[phone_number]": {
    "step": "string",
    "data": {
      "name": "string | undefined",
      "email": "string | undefined",
      "university": "string | undefined",
      "budget": "string | undefined",
      "entryDate": "string | undefined",
      "pendingRooms": "Array | undefined",
      "pricesMap": "Object | undefined"
    },
    "lastMessage": "ISO date string",
    "welcomeSent": "boolean",
    "lastWelcome": "ISO date string | null"
  }
}
```

### Possible `step` values

| Value | Description |
|---|---|
| `start` | Default state (auto-created by `getState`) |
| `viewing_rooms` | Browsing room cards |
| `secondary_menu` | Info submenu (prices, includes, location, rules) |
| `decision_process` | Asking if they want to start the process |
| `lead_name` | Collecting full name |
| `lead_email` | Collecting email |
| `lead_university` | Collecting university |
| `lead_budget` | Collecting monthly budget |
| `lead_date` | Collecting entry date |
| `completed` | Lead fully captured |
| `reactivated` | Lead that received cold reactivation |

### Conventions
- `data/estado.json` must not be edited manually.
- `data/estado.json.tmp` is the atomic write temp file (do not touch).
- `resetState` preserves `data.name` and `data.email` (if they exist) and `welcomeSent`/`lastWelcome` flags.

---

## API

### `GET /webhook` — Meta webhook verification

```http
GET /webhook?hub.mode=subscribe&hub.verify_token=<VERIFY_TOKEN>&hub.challenge=<CHALLENGE>
```

- **Response**: `200` with challenge body if `mode === 'subscribe'` and `token === VERIFY_TOKEN`.
- **Error response**: `403` if mismatch.
- **Validation**: `mode === 'subscribe'` AND `token === process.env.VERIFY_TOKEN`.

### `POST /webhook` — Inbound WhatsApp message

```http
POST /webhook
Content-Type: application/json

{
  "object": "whatsapp_business_account",
  "entry": [{
    "changes": [{
      "value": {
        "messages": [{
          "from": "573001234567",
          "id": "wamid.ID",
          "text": { "body": "1" }
        }]
      }
    }]
  }]
}
```

- **Response**: `200` immediate (no body).
- **Signature check**: `middleware/verifyMetaSignature.js` validates `X-Hub-Signature-256` against `APP_SECRET` before the body is processed. Rejects with `401` if invalid/missing (when `APP_SECRET` is set).
- **Rate limited**: `middleware/rateLimit.js`, 120 req/min per IP, `429` if exceeded.
- **Deduplication**: by `message.id` in `Set`, max 1000 entries.
- **Validations**: `body.object === 'whatsapp_business_account'`, `message` exists, `message.from` exists and is numeric.
- **Processing**: calls `handleMessage(from, text)` with `.catch()` to avoid unhandled rejections.

### Admin API (`/api`, mounted from `routes/api.js`)

All routes rate limited (60 req/min per IP) and, except `/api/health`, protected by `middleware/auth.js` (`x-api-key` header must match `ADMIN_API_KEY`).

- `GET /api/health` — public, `{ ok, service, ts }`.
- `GET /api/habitaciones` — rooms with decorated price tiers.
- `GET /api/leads` — all leads, most recent first.
- `GET /api/leads/:numero` — single lead, `404` if not found.
- `GET /api/stats` — lead counts by step + room counts.

### Number format contract
- No `+` or spaces: `573001234567` (country code + number).
- The code handles normalization as received from Meta.

### Non-existent endpoints (do not add without asking)
- Top-level `/health`, `/status`, `/ping` (note: `GET /api/health` does exist under the admin API).
- `/residentes/*` — removed on purpose; do not re-add.
- Swagger/OpenAPI documentation.

---

## Testing

### How to run

```bash
npm test
```

Uses Node built-in runner (`node:test`). No Jest or Mocha.

### What is tested

`tests/sheets.test.js` (4 tests):

1. `mapPrices indexes by normalized key (lowercase)` — verifies the map created by `mapPrices` has lowercase keys.
2. `mapPrices falls back to name when no id` — falls back to `nombre` as key if no `id` or `nomenclatura` exists.
3. `buildRoomCard without prices uses row price and minimum stay` — basic format without pricing tiers.
4. `buildRoomCard with prices shows pricing tiers` — full format with pricing table.

### Expected coverage
- **Critical**: `mapPrices` and `buildRoomCard` (already covered).
- **Desirable**: No more tests. If `sheets.js` is modified, update existing tests. No numerical coverage obligation.

### What NOT to test
- `estado.js` — touches filesystem.
- `whatsapp.js` — calls real Graph API (no mocks in the project).
- `menu.js` — complex state logic without mocks.

---

## Build and Deploy

### Build
No build step. It's plain JavaScript. `npm install` downloads the 4 dependencies.

```bash
npm install    # install axios + dotenv + express + nodemailer
npm start      # node index.js (default port 3000)
```

### Deploy

No deploy script. Manual process documented in `guia-bot-whatsapp.md`:

1. **Cloudflared quick tunnel** (dev): `cloudflared tunnel --url http://localhost:3000` gives an ephemeral `https://xxxx.trycloudflare.com` URL. Meta must point to `https://<tunnel>/webhook`, and the URL changes every restart. (`index.js` still sets `Bypass-Tunnel-Reminder`, a no-op leftover from an earlier LocalTunnel setup — harmless to keep, not required by Cloudflared.)
2. **Production**: deploy to any VPS/server supporting Node.js 18+. The webhook URL in Meta Developers must be set to `https://<domain>/webhook`.

### Pre-deploy checklist

- [ ] `.env` exists with all required variables.
- [ ] Google Sheets (`Habitaciones` and optional `Precios`) are **public**.
- [ ] `VERIFY_TOKEN` in `.env` matches the one configured in Meta Developers.
- [ ] `PHONE_NUMBER_ID` and `WHATSAPP_TOKEN` belong to the same Meta business.
- [ ] `APP_SECRET` set to the Meta app's App Secret (Basic Settings) — otherwise the webhook signature check is skipped.
- [ ] `ADMIN_API_KEY` set, and the same value configured in `admin-panel/src/environments/environment.ts` (`apiKey`) before building the panel for production.
- [ ] `data/estado.json` exists (auto-created, but verify write permissions).
- [ ] If using Meta templates: `TEMPLATE_REACTIVACION` approved in the Meta dashboard and exact name in `.env`.
- [ ] Port open (default 3000) or configured via `PORT`.
- [ ] `npm test` passes.
- [ ] `npm start` starts without errors, and no `⚠️ APP_SECRET`/`⚠️ ADMIN_API_KEY` warnings appear on startup.
- [ ] Test `GET /webhook` for verification.
- [ ] Send "hola" from a real WhatsApp number to verify the full menu.

### Variables that must match between environments

| Meta Developers | `.env` |
|---|---|
| Callback URL (Webhook) | Must point to `https://<host>/webhook` |
| Verify token | `VERIFY_TOKEN` |
| Phone Number ID | `PHONE_NUMBER_ID` |
| Meta-generated token | `WHATSAPP_TOKEN` |

### Git-ignored files

```
node_modules/
.env
data/estado.json
data/estado.json.tmp
```

---

## Known bugs (for the agent when debugging)

1. **README was out of date**: previously said state is "in memory" — corrected, it's actually persisted to disk on every mutation.
2. **Cold reactivation runs immediately on module load**: `setInterval` in `menu.js` has a callback with no initial delay. On startup, ALL cold leads get processed at once.
3. **Rate limiter is in-memory, per-process**: resets on restart and doesn't share state across multiple instances (fine for a single-process deployment, not for horizontal scaling).
4. **`ADMIN_API_KEY` ships baked into the Angular bundle** (`environment.ts`/`environment.development.ts`): it stops casual/automated scraping of `/api/*` but is visible to anyone who inspects the compiled JS — it is not a substitute for real user authentication on the admin panel.

---

## Debugging tips for the agent

- **Logs**: all logs use emoji. Search for `❌`, `⚠️`, `✅`, `📩`, `↩️`, `🚀`.
- **Typical "24h window closed" error**: codes `131047` or `131026` in `services/whatsapp.js`. Means more than 24h passed since the user's last message. Solution: use `sendTemplate`.
- **Sheets not working**: verify the sheet is public (test gviz endpoint manually in browser). Without `PRICE_SHEET_ID`, rooms use the row price without pricing tiers.
- **Meta rejects webhook**: verify `VERIFY_TOKEN` matches and the server is internet-accessible (not localhost).
- **Webhook returns 401**: `APP_SECRET` is set but the signature doesn't match — check it's the App Secret (Basic Settings), not `WHATSAPP_TOKEN`, and that no proxy is rewriting the request body.
- **`/api/*` returns 401**: `ADMIN_API_KEY` is set on the backend but the request is missing/mismatching `x-api-key` — check the Angular `environment.ts` value matches `.env`.
- **`.env` not loading**: `require('dotenv').config()` must be the first line of `index.js`. Do not move it.