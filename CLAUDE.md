# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es

Bot de WhatsApp (Node.js + Express) para "Sol Estudio HAB", arrendamiento de habitaciones
estudiantiles en Villavicencio. Recibe mensajes por el webhook de WhatsApp Business (Meta),
corre un menú conversacional, lista habitaciones desde Google Sheets y captura leads que se
notifican al administrador por WhatsApp. El bot está acotado a **conversaciones nuevas y
seguimiento de leads** — no envía recordatorios a residentes (esa funcionalidad se eliminó a
propósito, no la reintroduzcas salvo que se pida explícitamente).

También incluye un panel de administración en Angular (`admin-panel/`) que consume una API
propia (`routes/api.js`) para ver habitaciones, leads y estadísticas.

## Comandos

```bash
npm install      # instalar dependencias del bot
npm start        # arranca el servidor (node index.js) en PORT (default 3000)
```

Para el panel Angular (`admin-panel/`): `npm install` y `ng serve` dentro de ese subdirectorio.

No hay tests ni linter configurados en el bot (`npm test` corre `node --test tests/`, un único
archivo con 4 tests sobre `services/sheets.js`).

Para desarrollo local el webhook necesita ser accesible desde internet. Se usa el túnel rápido de
Cloudflare (`cloudflared tunnel --url http://localhost:3000`, sin cuenta ni dominio propio) — da
una URL efímera `https://xxxx.trycloudflare.com` que cambia en cada reinicio. Meta debe apuntar a
`https://<tu-tunel>/webhook` y `VERIFY_TOKEN` debe coincidir con el configurado en `.env`. El
código todavía trae un header `Bypass-Tunnel-Reminder` (ver `index.js`), remanente de una
configuración anterior con LocalTunnel; es inofensivo dejarlo (Cloudflared lo ignora) pero ya no
es necesario.

## Variables de entorno (`.env`)

Requeridas para el flujo principal: `PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`, `VERIFY_TOKEN`,
`NUMERO_ENRIQUE` (número del administrador que recibe los leads), `SHEET_ID`, `PORT`.

Seguridad (deberían estar configuradas en cualquier despliegue real, ver más abajo):
`APP_SECRET`, `ADMIN_API_KEY`.

Además, **no documentadas en el README** pero usadas por el código:
- `PRICE_SHEET_ID` — segunda hoja con tarifas (`services/sheets.js`). Sin ella, las fichas caen
  al precio por defecto de la fila.
- `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_SECURE` — para `services/email.js`.
- `TEMPLATE_REACTIVACION` / `TEMPLATE_LANG` (opcionales) — nombre de plantilla aprobada en Meta
  para la reactivación de leads fríos, que ocurre fuera de la ventana de 24h. Si no se define,
  ese envío sigue usando texto plano (y Meta lo rechazará si la ventana está cerrada).

`.env` ya existe en el repo con credenciales reales; no lo subas ni lo expongas.

## Arquitectura

Flujo de un mensaje entrante:

```
POST /webhook (index.js)
  ├─ middleware/verifyMetaSignature.js   valida X-Hub-Signature-256 con APP_SECRET
  ├─ middleware/rateLimit.js             límite por IP (120 req/min)
  └─> handlers/menu.js  handleMessage(from, text)
        ├─ services/estado.js   estado por número (step + data)
        ├─ services/sheets.js   habitaciones/precios desde Google Sheets
        └─ services/whatsapp.js sendMessage(to, text) -> Graph API
```

Flujo del panel admin:

```
Angular (admin-panel/) --x-api-key--> GET /api/* (routes/api.js)
  ├─ middleware/auth.js       exige x-api-key === ADMIN_API_KEY (excepto /api/health)
  ├─ middleware/rateLimit.js  límite por IP (60 req/min)
  ├─ services/sheets.js       -> /api/habitaciones
  └─ services/estado.js       -> /api/leads, /api/stats
```

- **`handlers/menu.js`** es el cerebro. Es una **máquina de estados conversacional**: cada número
  tiene un `step` (`start`, `viewing_rooms`, `secondary_menu`, `decision_process`,
  `lead_name`/`lead_email`/`lead_university`/`lead_budget`/`lead_date`, `completed`,
  `reactivated`) — claves en **inglés** (una versión anterior usaba `paso`/`datos` en español;
  `routes/api.js` todavía lee ambos esquemas por compatibilidad con estados viejos en disco).
  `handleMessage` enruta según el `step` actual + el texto. Las opciones de menú son numéricas
  (1–7). El email y el presupuesto (`lead_budget`) se validan (formato de correo y solo dígitos
  respectivamente); si no pasan la validación, se vuelve a pedir el dato.
  Hay dos categorías de "palabras de reinicio": los saludos explícitos (`hola`, `menu`, `inicio`,
  `hi`...) reinician el menú en cualquier estado activo; las frases de intención genérica
  (`quiero`, `busco`, `precio`, `información`...) **solo** reinician en el primer contacto
  (`step === 'start'`), para que una respuesta normal del usuario a mitad de conversación
  (p. ej. "busco algo con lavadero") no tire el flujo por accidente.
- **`services/estado.js`** persiste el estado **en disco** en `data/estado.json` (escritura
  atómica `.tmp` + rename) — el estado sobrevive reinicios del servidor. `resetState` conserva el
  `name` del lead.
- **`services/sheets.js`** lee Google Sheets vía el endpoint público gviz
  (`/gviz/tq?tqx=out:json`), sin API key — la hoja debe ser pública. Pestañas esperadas:
  `Habitaciones` (columnas incluyen `estado` con valores `disponible`/`en_proceso`, `nombre`,
  `descripcion_corta`, `descripcion_completa`, `precio`, `video_url`) y `Precios`. El matching
  de precios a habitación se hace por clave normalizada (`id`/`nomenclatura`/`nombre`).
- **`services/whatsapp.js`** envía vía Graph API `v18.0`. Además de `sendMessage` (texto plano,
  devuelve `true`/`false`, distingue el error de "ventana de 24h cerrada" códigos 131047/131026) y
  `sendTemplate` (plantillas aprobadas, necesarias fuera de la ventana de 24h), expone
  `sendButtons(to, bodyText, buttons)` (botones nativos, máx. 3) y `sendList(to, bodyText,
  buttonLabel, sectionTitle, rows)` (lista nativa, máx. 10 filas). `handlers/menu.js` usa estos
  dos para todos los menús en vez de texto con números — el `id` de cada botón/fila es el mismo
  dígito que antes (`'1'`..`'7'`, `'0'`, `'8'`). `index.js` extrae ese `id` de
  `message.interactive.button_reply`/`list_reply` y lo pasa a `handleMessage` como si fuera texto
  escrito, así que el enrutamiento por `switch (input)` no cambió. Escribir el número a mano sigue
  funcionando como respaldo.

### Seguridad

- **Firma del webhook**: `middleware/verifyMetaSignature.js` valida `X-Hub-Signature-256`
  (HMAC-SHA256 del body crudo con `APP_SECRET`, el App Secret de la app de Meta). Si `APP_SECRET`
  no está configurado, se salta la validación y se avisa por consola al arrancar — no romper este
  fail-open sin avisar al usuario, pero tampoco quitar el warning.
- **API key en `/api/*`**: `middleware/auth.js` exige header `x-api-key === ADMIN_API_KEY` en
  todas las rutas de `routes/api.js` excepto `/api/health`. El panel Angular la envía vía un
  interceptor (`admin-panel/src/app/core/interceptors/api-key.interceptor.ts`) leyendo
  `environment.apiKey`, que debe coincidir con `ADMIN_API_KEY` del backend. Esa key queda visible
  en el bundle compilado del navegador — protege contra scraping automatizado, no es un login real.
- **Rate limiting**: `middleware/rateLimit.js`, en memoria por IP, sin dependencias externas.

### Tareas programadas (setInterval, no cron)

- En `handlers/menu.js` (al cargar el módulo) corre `reactivateColdLeads` **cada hora**, que
  reenvía mensaje a leads cuya última actividad cae en la ventana 23–24h y no completaron
  (`getLeadsToReactivate` en `estado.js`). La ventana 23–24h existe para reactivar antes de que se
  cierre la ventana de 24h gratis de WhatsApp. **Ojo**: corre también de inmediato al cargar el
  módulo (sin delay inicial), así que al reiniciar el servidor se procesan todos los leads fríos
  acumulados de una vez.
- No hay más tareas programadas. `handlers/residentes.js` (recordatorios de basura y áreas
  comunes) y los endpoints `POST /residentes/basura` / `POST /residentes/areas` se eliminaron.

## Notas / trampas

- **`handlers/menu_fixed.js`** ya no existe en el repo. Si reaparece, no está importado en ningún
  lado (`index.js` usa `./handlers/menu`); no lo edites esperando que afecte el comportamiento.
- El `switch (input)` del menú principal en `menu.js` tiene su `default` correctamente envuelto en
  llaves (`default: { ... }`) y cada `case` hace `return`; no hay fall-through. (Documentación
  anterior de este archivo advertía de un bug de indentación aquí; ya no aplica.)
- `services/email.js` existe y está completo, pero **no se invoca** desde ningún flujo activo
  salvo la notificación de leads completados (si `EMAIL_ENRIQUE` está configurado).
- Todo el contenido de cara al usuario está hardcodeado en español dentro de los handlers (no hay
  i18n ni plantillas externas).
- `handlers/residentes.js` fue eliminado deliberadamente: el bot ya no envía recordatorios a
  residentes, solo atiende conversaciones nuevas y seguimiento de leads.
