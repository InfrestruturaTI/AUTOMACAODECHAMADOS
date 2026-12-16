const axios = require('axios');
const config = require('../config');
const { getAccessToken, getServiceUserId } = require('./supabaseAuth');

const client = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

async function authHeaders() {
  const accessToken = await getAccessToken();
  return {
    apikey: config.supabase.anonKey,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Cria uma pausa de venda (tabela sales_pauses). pause_reason e fixo em
 * "Ruptura" porque e o unico motivo usado nos registros reais ate hoje.
 */
async function createPause({ item, store, requester, channels }) {
  const pauseUserId = await getServiceUserId();
  const headers = await authHeaders();

  const response = await client.post(
    '/rest/v1/sales_pauses',
    {
      item,
      store,
      requester,
      channels,
      pause_reason: 'Ruptura',
      is_active: true,
      paused_at: new Date().toISOString(),
      pause_user_id: pauseUserId,
    },
    { headers: { ...headers, Prefer: 'return=representation' } }
  );

  return response.data?.[0] ?? null;
}

module.exports = { createPause };
