const axios = require('axios');
const config = require('../config');
const { getAccessToken } = require('./supabaseAuth');

const client = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

let cachedReasons = null;
let cachedAt = 0;
const CACHE_MS = 10 * 60 * 1000;

/**
 * Lista de motivos (reasons.id/title) cadastrados no sistema de chamados,
 * cacheada por 10 minutos - usada para tentar casar automaticamente a
 * mensagem do WhatsApp com um motivo especifico existente.
 */
async function getReasons() {
  if (cachedReasons && Date.now() - cachedAt < CACHE_MS) {
    return cachedReasons;
  }

  const accessToken = await getAccessToken();
  const response = await client.get('/rest/v1/reasons?select=id,title', {
    headers: {
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  cachedReasons = response.data;
  cachedAt = Date.now();
  return cachedReasons;
}

/**
 * Cria um motivo novo quando nenhum dos existentes bate com confianca
 * suficiente com a mensagem - fica sinalizado no titulo pra alguem revisar
 * e, se fizer sentido, renomear/mesclar com um motivo ja existente depois.
 */
async function createReason(title) {
  const accessToken = await getAccessToken();
  const response = await client.post(
    '/rest/v1/reasons',
    { title, default_priority: 'media' },
    {
      headers: {
        apikey: config.supabase.anonKey,
        Authorization: `Bearer ${accessToken}`,
        Prefer: 'return=representation',
      },
    }
  );

  cachedReasons = null; // invalida cache pra proxima mensagem parecida já casar com este

  return response.data?.[0] ?? null;
}

module.exports = { getReasons, createReason };
