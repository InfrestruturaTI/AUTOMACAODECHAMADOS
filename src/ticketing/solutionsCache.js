const axios = require('axios');
const config = require('../config');
const { getAccessToken } = require('./supabaseAuth');
const { normalize } = require('../pipeline/shortlistReasons');

const client = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

const CACHE_MS = 10 * 60 * 1000;
// O historico muda devagar (e uma leitura de 1.000 chamados), entao vale um
// cache mais longo que o do catalogo.
const HISTORY_CACHE_MS = 30 * 60 * 1000;
// Teto do PostgREST por padrao - pedir mais nao traz mais.
const HISTORY_LIMIT = 1000;

let cachedSolutions = null;
let cachedSolutionsAt = 0;
let cachedHistory = null;
let cachedHistoryAt = 0;

/**
 * Catalogo da "caixinha Solucao" do chamado (tickets.solution_id -> solutions).
 *
 * No banco a coluna do texto chama `description`, mas aqui ela vira `title`:
 * o recorte por palavra e o match por regex (pipeline/shortlistReasons,
 * pipeline/matchReason) sao os MESMOS usados pros motivos e esperam esse
 * formato - assim os dois catalogos passam pelo mesmo caminho.
 *
 * NAO existe createSolution de proposito. Foi exatamente o
 * "cadastra-quando-nao-casa" que encheu o catalogo de motivos de lixo (265
 * motivos, ~50 duplicados/vazios - ver ticketService). Sem candidato bom, o
 * chamado fecha com a solucao EM BRANCO pra alguem escolher na mao.
 */
async function getSolutions() {
  if (cachedSolutions && Date.now() - cachedSolutionsAt < CACHE_MS) {
    return cachedSolutions;
  }

  const accessToken = await getAccessToken();
  const { data } = await client.get('/rest/v1/solutions?select=id,description&order=description', {
    headers: {
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  cachedSolutions = (data ?? [])
    .filter((s) => s.id && s.description?.trim())
    .map((s) => ({ id: s.id, title: s.description.trim() }));
  cachedSolutionsAt = Date.now();
  return cachedSolutions;
}

/**
 * Quais solucoes o time REALMENTE usou pra cada motivo, nos ultimos chamados
 * finalizados - do mais usado pro menos usado.
 *
 * Isso e o que faz a escolha automatica ter chance de acertar. O catalogo tem
 * 205 solucoes e o texto delas descreve a ACAO ("Item alocado para o local
 * correto"), enquanto o titulo do chamado descreve o PROBLEMA ("coxinha nao sai
 * no KDS 2") - as duas frases nao compartilham palavra nenhuma, entao recortar
 * candidato por semelhanca de texto perde justamente a solucao certa. O
 * historico resolve isso: pro motivo "Solicitacao para realocar item em KDS" o
 * time usou "Item realocado" em 9 de 15 chamados.
 *
 * Retorna Map(reason_id -> [{ id, title, usos }]) ordenado por uso.
 */
async function getSolutionsByReason() {
  if (cachedHistory && Date.now() - cachedHistoryAt < HISTORY_CACHE_MS) {
    return cachedHistory;
  }

  const [solutions, accessToken] = await Promise.all([getSolutions(), getAccessToken()]);
  const tituloPorId = new Map(solutions.map((s) => [s.id, s.title]));

  const { data } = await client.get(
    '/rest/v1/tickets?select=reason_id,solution_id&solution_id=not.is.null&reason_id=not.is.null' +
      `&order=created_at.desc&limit=${HISTORY_LIMIT}`,
    {
      headers: {
        apikey: config.supabase.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const contagem = new Map();
  for (const row of data ?? []) {
    if (!tituloPorId.has(row.solution_id)) continue; // solucao apagada do catalogo
    if (!contagem.has(row.reason_id)) contagem.set(row.reason_id, new Map());
    const porSolucao = contagem.get(row.reason_id);
    porSolucao.set(row.solution_id, (porSolucao.get(row.solution_id) ?? 0) + 1);
  }

  cachedHistory = new Map(
    [...contagem].map(([reasonId, porSolucao]) => [
      reasonId,
      [...porSolucao]
        .sort((a, b) => b[1] - a[1])
        .map(([id, usos]) => ({ id, title: tituloPorId.get(id), usos })),
    ])
  );
  cachedHistoryAt = Date.now();
  return cachedHistory;
}

/** Acha uma solucao do catalogo pelo texto exato (ignora caixa/acento/pontuacao). */
function findByTitle(solutions, texto) {
  const key = (t) =>
    normalize(t || '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const alvo = key(texto);
  return (solutions ?? []).find((s) => key(s.title) === alvo) ?? null;
}

module.exports = { getSolutions, getSolutionsByReason, findByTitle };
