const cors = require('cors');
const config = require('../config');

/**
 * O id da extensao so e conhecido depois de carrega-la no Chrome, e ele muda
 * quando a pasta e recarregada como "unpacked". Por isso a regra:
 *
 *   - ALLOWED_ORIGINS preenchido  -> vale exatamente essa lista (producao);
 *   - ALLOWED_ORIGINS vazio       -> qualquer chrome-extension:// passa, e
 *                                    mais nada (desenvolvimento).
 *
 * Pedido sem Origin (curl, webhook do WAHA, healthcheck) passa: a protecao
 * desses e o JWT e o X-Webhook-Secret, nao o CORS.
 */
function origemPermitida(origin, callback) {
  if (!origin) return callback(null, true);

  if (config.allowedOrigins.length > 0) {
    return callback(null, config.allowedOrigins.includes(origin));
  }

  return callback(null, origin.startsWith('chrome-extension://'));
}

const corsMiddleware = cors({
  origin: origemPermitida,
  credentials: false,
  allowedHeaders: ['Content-Type', 'Authorization'],
});

module.exports = { corsMiddleware, origemPermitida };
