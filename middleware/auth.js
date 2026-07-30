const crypto = require('crypto');

/**
 * Protege rutas de administración con un API key compartido (header x-api-key).
 * Si ADMIN_API_KEY no está configurado, deja pasar pero avisa en consola en cada
 * arranque (fail-open intencional para no romper despliegues aún no migrados).
 */
function requireApiKey(req, res, next) {
  const expected = process.env.ADMIN_API_KEY;

  if (!expected) {
    console.warn('⚠️ ADMIN_API_KEY no configurado: /api/* está sin autenticación');
    return next();
  }

  const provided = req.get('x-api-key') || '';
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(provided);

  const valid = expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!valid) {
    console.error(`❌ Acceso denegado a ${req.originalUrl} (API key inválida o ausente)`);
    return res.status(401).json({ error: 'No autorizado' });
  }

  next();
}

module.exports = { requireApiKey };
