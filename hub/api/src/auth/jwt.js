const jwt = require('jsonwebtoken');
const config = require('../config');

/**
 * JWT em header, e nao cookie de sessao: a extensao roda na origem
 * `chrome-extension://<id>`, e cookie de outra origem nao viaja. O mesmo token
 * serve pro REST (Authorization: Bearer) e pro handshake do Socket.io.
 */
function assinar(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    config.jwt.secret,
    { expiresIn: `${config.jwt.ttlHours}h` }
  );
}

/** Devolve o payload ou null - nunca lanca, pra quem chama decidir o 401. */
function verificar(token) {
  if (typeof token !== 'string' || !token) return null;
  try {
    return jwt.verify(token, config.jwt.secret);
  } catch {
    return null;
  }
}

/** Le o token de `Authorization: Bearer <token>`. */
function doHeader(req) {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

module.exports = { assinar, verificar, doHeader };
