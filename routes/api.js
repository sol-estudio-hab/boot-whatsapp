const express = require('express');
const router = express.Router();

const { getRooms, getPrices, mapPrices } = require('../services/sheets');
const { getAllStates } = require('../services/estado');
const { requireApiKey } = require('../middleware/auth');

// ─── CORS ────────────────────────────────────────────────────────────────────
// The Angular admin panel runs on a different origin during development
// (e.g. http://localhost:4200) and consumes these endpoints. Allow it here.
router.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, x-api-key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

/**
 * Normalizes a string key to lowercase with trimmed whitespace.
 * Mirrors the matching logic in services/sheets.js so prices line up
 * with their room.
 */
function normalizeKey(value) {
  return String(value || '').toLowerCase().trim();
}

/** Attaches the matched price tiers to a room object. */
function decorateRoom(room, priceMap) {
  const key = normalizeKey(room.id || room.nomenclatura || room.nombre);
  return { ...room, precios: priceMap[key] || null };
}

/** Coerces a Date or ISO string into an ISO string (or null). */
function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

// The persisted estado.json uses Spanish keys (paso/datos/ultimoMensaje…) while
// the current estado.js writes English keys (step/data/lastMessage…). Read both
// so the panel reflects real data regardless of which version wrote the entry.
function resolveStep(state) {
  return state.step ?? state.paso ?? null;
}

/** Shapes a raw conversation state into a lead record for the panel. */
function toLead(numero, state) {
  const data = state.data ?? state.datos ?? {};
  return {
    numero,
    step: resolveStep(state),
    nombre: data.name ?? data.nombre ?? null,
    data,
    welcomeSent: !!(state.welcomeSent ?? state.bienvenidaEnviada),
    lastMessage: toIso(state.ultimoMensaje ?? state.lastMessage),
    lastWelcome: toIso(state.ultimoBienvenida ?? state.lastWelcome),
  };
}

// ─── HEALTH ──────────────────────────────────────────────────────────────────
// Público a propósito (no expone datos), útil para monitoreo externo.
router.get('/health', (req, res) => {
  res.json({ ok: true, service: 'sol-estudio-hab', ts: new Date().toISOString() });
});

// A partir de aquí, todo expone datos de habitaciones y leads: requiere API key.
router.use(requireApiKey);

// ─── ROOMS ───────────────────────────────────────────────────────────────────
router.get('/habitaciones', async (req, res) => {
  try {
    const { disponibles, enProceso } = await getRooms();
    const priceMap = mapPrices(await getPrices());
    res.json({
      disponibles: disponibles.map(r => decorateRoom(r, priceMap)),
      enProceso: enProceso.map(r => decorateRoom(r, priceMap)),
    });
  } catch (err) {
    console.error('GET /api/habitaciones failed:', err);
    res.status(502).json({ error: 'No se pudieron leer las habitaciones' });
  }
});

// ─── LEADS ───────────────────────────────────────────────────────────────────
router.get('/leads', (req, res) => {
  const states = getAllStates();
  const leads = Object.entries(states)
    .map(([numero, state]) => toLead(numero, state))
    .sort((a, b) => new Date(b.lastMessage) - new Date(a.lastMessage));
  res.json(leads);
});

router.get('/leads/:numero', (req, res) => {
  const states = getAllStates();
  const state = states[req.params.numero];
  if (!state) return res.status(404).json({ error: 'Lead no encontrado' });
  res.json(toLead(req.params.numero, state));
});

// ─── STATS ───────────────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  const states = getAllStates();
  const byStep = {};
  let total = 0;
  for (const state of Object.values(states)) {
    total += 1;
    const step = resolveStep(state) || 'desconocido';
    byStep[step] = (byStep[step] || 0) + 1;
  }

  let rooms = { disponibles: 0, enProceso: 0 };
  try {
    const r = await getRooms();
    rooms = { disponibles: r.disponibles.length, enProceso: r.enProceso.length };
  } catch (err) {
    console.error('GET /api/stats: rooms unavailable:', err.message);
  }

  // Acepta ambos esquemas: inglés (completed/reactivated) y español (completado/reactivado).
  const completados = (byStep['completed'] || 0) + (byStep['completado'] || 0);
  const reactivados = (byStep['reactivated'] || 0) + (byStep['reactivado'] || 0);

  res.json({
    leads: {
      total,
      completados,
      reactivados,
      enProceso: total - completados - reactivados,
      byStep,
    },
    rooms,
  });
});

module.exports = router;
