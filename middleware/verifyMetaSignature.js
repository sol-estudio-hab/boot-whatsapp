const crypto = require('crypto');

/**
 * Valida que POST /webhook venga realmente de Meta, comparando la firma
 * X-Hub-Signature-256 (HMAC-SHA256 del body crudo con el App Secret) para
 * evitar que cualquiera con la URL pueda inyectar mensajes falsos.
 * Requiere que express.json() haya guardado el body crudo en req.rawBody.
 */
function verifyMetaSignature(req, res, next) {
  const APP_SECRET = process.env.APP_SECRET;

  if (!APP_SECRET) {
    console.warn('⚠️ APP_SECRET no configurado: la firma del webhook no se está validando');
    return next();
  }

  const signatureHeader = req.get('x-hub-signature-256');
  if (!signatureHeader || !req.rawBody) {
    console.error('❌ Webhook rechazado: falta la firma X-Hub-Signature-256');
    return res.sendStatus(401);
  }

  const expected = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(req.rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected);
  const receivedBuf = Buffer.from(signatureHeader);

  const valid = expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!valid) {
    console.error('❌ Webhook rechazado: firma inválida');
    return res.sendStatus(401);
  }

  next();
}

module.exports = { verifyMetaSignature };
