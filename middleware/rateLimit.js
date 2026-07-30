/**
 * Rate limiter en memoria por IP, sin dependencias externas.
 * Ventana deslizante simple: cuenta solicitudes por IP dentro de `windowMs`
 * y rechaza con 429 si se supera `max`.
 */
function createRateLimiter({ windowMs, max }) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (now - entry.start > windowMs) hits.delete(key);
    }
  }, windowMs).unref();

  return function rateLimiter(req, res, next) {
    const key = req.ip;
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      console.warn(`⚠️ Rate limit excedido para ${key} en ${req.path}`);
      return res.status(429).json({ error: 'Demasiadas solicitudes, intenta de nuevo más tarde' });
    }
    next();
  };
}

module.exports = { createRateLimiter };
