require('dotenv').config();
const express = require('express');
const app = express();

// Guarda el body crudo (necesario para validar la firma X-Hub-Signature-256 de Meta).
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));

app.use((req, res, next) => {
  res.setHeader('Bypass-Tunnel-Reminder', 'true');
  next();
});

const { handleMessage } = require('./handlers/menu');
const { verifyMetaSignature } = require('./middleware/verifyMetaSignature');
const { createRateLimiter } = require('./middleware/rateLimit');

const webhookLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120 });
const apiLimiter      = createRateLimiter({ windowMs: 60 * 1000, max: 60 });

// ─── ADMIN API (consumida por el panel Angular) ──────────────────────────────
app.use('/api', apiLimiter, require('./routes/api'));

// ─── VERIFICACIÓN DEL WEBHOOK DE META ────────────────────────────────────────
app.get('/webhook', (req, res) => {
  const mode      = req.query['hub.mode'];
  const token     = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
    console.log('✅ Webhook verified successfully');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ─── WEBHOOK DE MENSAJES ENTRANTES ───────────────────────────────────────────
// Meta reintenta el webhook si no recibe 200 rápido o cree que falló.
// Guardamos los IDs ya vistos para no procesar el mismo mensaje dos veces.
const processedMessages = new Set();
const MAX_IDS_IN_MEMORY = 1000;

app.post('/webhook', webhookLimiter, verifyMetaSignature, (req, res) => {
  res.sendStatus(200);

  const body = req.body;
  if (body.object !== 'whatsapp_business_account') return;

  const message = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message) return;

  const from = message.from;
  if (!from || !/^\d+$/.test(from)) return;

  if (message.id) {
    if (processedMessages.has(message.id)) {
      console.log(`↩️ Duplicate message ignored: ${message.id}`);
      return;
    }
    processedMessages.add(message.id);
    if (processedMessages.size > MAX_IDS_IN_MEMORY) {
      processedMessages.delete(processedMessages.values().next().value);
    }
  }

  // Los botones y listas nativas llegan como message.interactive en vez de
  // message.text; su `id` (p. ej. '1', '7', '0') se usa como si fuera el texto
  // escrito, así el enrutamiento numérico existente en handlers/menu.js no cambia.
  const interactiveReply = message.interactive?.button_reply || message.interactive?.list_reply;
  const text = interactiveReply ? interactiveReply.id : (message.text?.body?.trim() || '');
  console.log(`📩 Message from ${from}: ${text}`);

  handleMessage(from, text).catch(err => {
    console.error(`❌ Error processing message from ${from}:`, err);
  });
});

// ─── ARRANQUE ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Sol Estudio HAB Bot running on port ${PORT}`);

  if (!process.env.APP_SECRET) {
    console.warn('⚠️ APP_SECRET no está definido: la firma del webhook no se valida (ver .env.example)');
  }
  if (!process.env.ADMIN_API_KEY) {
    console.warn('⚠️ ADMIN_API_KEY no está definido: /api/* queda sin autenticación (ver .env.example)');
  }
});
