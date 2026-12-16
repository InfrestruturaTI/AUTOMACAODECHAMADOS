/**
 * Guarda os messageId ja processados por um tempo curto pra detectar
 * reenvio do mesmo evento pelo WAHA (webhook retry) e evitar abrir o
 * mesmo chamado / mandar a mesma confirmacao duas vezes no grupo.
 */
const TTL_MS = 10 * 60 * 1000;

const seen = new Map();

function cleanup() {
  const now = Date.now();
  for (const [id, expiresAt] of seen) {
    if (expiresAt <= now) seen.delete(id);
  }
}

/**
 * Retorna true se esse messageId ja foi visto (dentro do TTL) - nesse caso
 * ja marca como visto de novo (renova o TTL) e quem chamou deve ignorar o
 * evento. Se for a primeira vez, marca como visto e retorna false.
 */
function isDuplicate(messageId) {
  cleanup();
  if (seen.has(messageId)) return true;
  seen.set(messageId, Date.now() + TTL_MS);
  return false;
}

module.exports = { isDuplicate };
