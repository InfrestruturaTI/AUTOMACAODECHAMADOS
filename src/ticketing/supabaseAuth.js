const axios = require('axios');
const config = require('../config');

const authClient = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

let cachedToken = null;
let cachedUserId = null;
let cachedExpiresAt = 0;

function decodeJwtSub(token) {
  const payloadB64 = token.split('.')[1];
  const json = Buffer.from(payloadB64, 'base64').toString('utf-8');
  return JSON.parse(json).sub;
}

/**
 * Faz login (grant_type=password) na conta de servico e retorna um access_token
 * valido, reaproveitando o token em cache ate 1 minuto antes de expirar.
 */
async function getAccessToken() {
  if (cachedToken && Date.now() < cachedExpiresAt) {
    return cachedToken;
  }

  const response = await authClient.post(
    '/auth/v1/token?grant_type=password',
    {
      email: config.supabase.authEmail,
      password: config.supabase.authPassword,
    },
    {
      headers: {
        apikey: config.supabase.anonKey,
        'Content-Type': 'application/json',
      },
    }
  );

  cachedToken = response.data.access_token;
  cachedUserId = decodeJwtSub(cachedToken);
  const expiresInMs = (response.data.expires_in ?? 3600) * 1000;
  cachedExpiresAt = Date.now() + expiresInMs - 60_000;

  return cachedToken;
}

/**
 * UUID do usuario (conta de servico) autenticado - usado em campos como
 * pause_user_id/resume_user_id que exigem um usuario valido do sistema.
 */
async function getServiceUserId() {
  await getAccessToken();
  return cachedUserId;
}

module.exports = { getAccessToken, getServiceUserId };
