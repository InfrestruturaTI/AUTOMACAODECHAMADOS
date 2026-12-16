const crypto = require('crypto');
const config = require('../config');

const COOKIE_NAME = 'painel_sessao';

/**
 * Token de sessao assinado com HMAC (sem dependencia externa): o payload e so
 * a data de expiracao, entao nao ha nada sensivel dentro do cookie - se a
 * assinatura confere e a data nao passou, a sessao e valida.
 */
function sign(payload) {
  return crypto.createHmac('sha256', config.dashboard.sessionSecret).update(payload).digest('hex');
}

function createToken() {
  const expiresAt = Date.now() + config.dashboard.sessionTtlHours * 60 * 60 * 1000;
  const payload = String(expiresAt);
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return false;

  const separator = token.lastIndexOf('.');
  if (separator <= 0) return false;

  const payload = token.slice(0, separator);
  const provided = token.slice(separator + 1);
  const expected = sign(payload);

  // timingSafeEqual joga se os buffers tiverem tamanhos diferentes - compara o
  // tamanho antes (o tamanho do hex do HMAC e fixo, entao nao vaza nada).
  if (provided.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return false;

  const expiresAt = Number(payload);
  return Number.isFinite(expiresAt) && Date.now() < expiresAt;
}

/**
 * Compara a senha por hash de tamanho fixo para nao vazar o tamanho da senha
 * correta nem permitir descobrir prefixo por tempo de resposta.
 */
function checkPassword(provided) {
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(config.dashboard.password).digest();
  return crypto.timingSafeEqual(a, b);
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;

  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

/**
 * Marca Secure quando a requisicao chegou por HTTPS - atras de proxy reverso
 * (nginx/Cloudflare) a conexao interna e HTTP, por isso olha tambem o
 * X-Forwarded-Proto. COOKIE_SECURE=true forca em qualquer caso.
 */
function isSecureRequest(req) {
  if (config.dashboard.cookieSecure) return true;
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req, res) {
  const maxAgeSeconds = config.dashboard.sessionTtlHours * 60 * 60;
  const attrs = [
    `${COOKIE_NAME}=${createToken()}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req, res) {
  const attrs = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function isAuthenticated(req) {
  return verifyToken(readCookie(req, COOKIE_NAME));
}

/**
 * Middleware das rotas do painel. Cookie (e nao header Authorization) porque o
 * EventSource do /api/calls/stream nao permite mandar headers customizados,
 * mas manda cookie de mesma origem automaticamente.
 */
function requireAuth(req, res, next) {
  if (isAuthenticated(req)) return next();
  res.status(401).json({ error: 'nao autenticado' });
}

module.exports = {
  requireAuth,
  isAuthenticated,
  checkPassword,
  setSessionCookie,
  clearSessionCookie,
};
