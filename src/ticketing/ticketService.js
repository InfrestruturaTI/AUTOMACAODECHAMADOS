const axios = require('axios');
const config = require('../config');
const { getAccessToken } = require('./supabaseAuth');
const { getReasons, createReason } = require('./reasonsCache');
const { matchReason } = require('../pipeline/matchReason');
const { matchReasonWithAI } = require('../pipeline/matchReasonAI');
const { isDescriptive, findEquivalent, AUTO_SUFFIX } = require('./reasonGuard');

const TYPE_LABELS = {
  SUPORTE: 'Suporte',
  PAUSA_MATERIAL: 'Pausa',
  DESPAUSA_MATERIAL: 'Despausa',
};

const client = axios.create({
  baseURL: config.supabase.url,
  timeout: config.supabase.timeoutMs,
});

/**
 * O titulo do chamado e o que o time de TI ve na fila, entao a @mencao ao bot
 * nao pode vazar pra dentro dele (a versao anterior gerava titulos como
 * "Suporte - erro @31474124345362").
 */
function buildTitle(type, description) {
  const label = TYPE_LABELS[type] ?? type;
  const cleaned = description
    .replace(/@\d{5,20}/g, ' ')
    .replace(/\s*(por favor|pfv|obrigad[oa]s?)\.?$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s.,;:!-]+$/, '')
    .trim();

  const title = `${label} - ${cleaned || description.trim()}`;
  return title.length > 140 ? `${title.slice(0, 137)}...` : title;
}

/**
 * Chamados de Pausa/Despausa sempre usam o motivo fixo "RUPTURA" (ja
 * cadastrado no sistema) - nao faz sentido tentar casar com a lista de
 * motivos de suporte tecnico pra esses.
 */
function findRupturaReason(reasons) {
  return reasons.find((r) => r.title?.trim().toUpperCase() === 'RUPTURA') ?? null;
}

// Grupos "CP/NZ" atendem 2 lojas, entao o MESMO problema abre 2 chamados - e a
// versao anterior resolvia o motivo duas vezes, gastando o dobro do orcamento de
// tokens/minuto da Groq (e dobrando a chance de 429 justo no segundo chamado).
// Janela curta: so precisa cobrir os milissegundos entre os dois chamados.
const REASON_MEMO_MS = 60 * 1000;
const reasonMemo = new Map();

function memoGet(key) {
  const hit = reasonMemo.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > REASON_MEMO_MS) {
    reasonMemo.delete(key);
    return undefined;
  }
  return hit.id;
}

function memoSet(key, id) {
  reasonMemo.set(key, { id, at: Date.now() });
  // Limpeza preguicosa: sem isso o Map cresceria pra sempre no processo.
  if (reasonMemo.size > 500) {
    for (const [k, v] of reasonMemo) {
      if (Date.now() - v.at > REASON_MEMO_MS) reasonMemo.delete(k);
    }
  }
}

/**
 * Pra chamados de SUPORTE, acha o motivo mais adequado entre os JA cadastrados.
 * Cadastrar um motivo novo e o ultimo recurso, e so acontece se a descricao
 * realmente identificar um problema novo.
 *
 * O catalogo real chegou a 265 motivos com ~50 lixos ("erro", "ajuda",
 * "é @31474124345362", varios duplicados) porque a versao anterior cadastrava
 * um motivo novo sempre que o match falhava - inclusive quando a falha era
 * rate limit da Groq ou uma descricao vazia vinda do fallback por regex. Cada
 * lixo cadastrado virava candidato pro chamado seguinte, piorando o proximo
 * match. As tres guardas abaixo cortam esse ciclo.
 *
 * `criarSeFaltar: false` faz a funcao SO escolher entre os existentes. E o que
 * o fechamento de chamados usa (ticketClosingService): cadastrar motivo novo a
 * partir de um chamado que esta sendo arquivado nao ajuda triagem nenhuma e so
 * arrisca poluir o catalogo de novo.
 */
async function resolveReasonId(type, description, rawText, { criarSeFaltar = true } = {}) {
  if (type !== 'SUPORTE') {
    const reasons = await getReasons().catch(() => []);
    return findRupturaReason(reasons)?.id ?? null;
  }

  const memoKey = `${type}|${criarSeFaltar}|${description.trim().toLowerCase()}`;
  const memoized = memoGet(memoKey);
  if (memoized !== undefined) return memoized;

  const resolved = await resolveSuporteReasonId(description, rawText, criarSeFaltar);
  memoSet(memoKey, resolved);
  return resolved;
}

async function resolveSuporteReasonId(description, rawText, criarSeFaltar) {
  const reasons = await getReasons().catch((err) => {
    console.error('[reasons:erro]', err.message);
    return [];
  });

  let matched;
  let iaFalhou = false;
  try {
    matched = await matchReasonWithAI(description, reasons, rawText);
  } catch (err) {
    console.error('[reasons:ia-erro]', err.response?.data ?? err.message);
    iaFalhou = true;
    matched = matchReason(description, reasons); // IA fora do ar -> cai pro regex
  }

  if (matched) {
    if (matched.confidence === 'baixa') {
      console.warn(`[reasons:confianca-baixa] "${description}" -> "${matched.title}" (usando mesmo assim)`);
    }
    return matched.id;
  }

  // GUARDA 1: a IA nao respondeu (rate limit, timeout, modelo fora). Nao da pra
  // concluir que o motivo nao existe - cadastrar aqui e o que entupiu o catalogo.
  if (iaFalhou) {
    console.warn(`[reasons:sem-match] IA indisponivel para "${description}" - chamado vai sem motivo (triagem manual)`);
    return null;
  }

  // GUARDA 2: descricao vaga nao vira motivo permanente.
  if (!isDescriptive(description)) {
    console.warn(`[reasons:descricao-vaga] "${description}" - chamado vai sem motivo (triagem manual)`);
    return null;
  }

  // GUARDA 3: nao duplicar um motivo que ja existe com outro nome/pontuacao.
  const equivalent = findEquivalent(description, reasons);
  if (equivalent) {
    console.log(`[reasons:reaproveitado] "${description}" -> "${equivalent.title}"`);
    return equivalent.id;
  }

  // GUARDA 4: quem chamou quer so escolher entre os existentes (fechamento).
  if (!criarSeFaltar) {
    console.warn(`[reasons:sem-match] "${description}" - motivo fica em branco (sem cadastrar novo)`);
    return null;
  }

  try {
    const created = await createReason(`${description}${AUTO_SUFFIX}`.slice(0, 255));
    console.log('[reasons:criado]', created?.title);
    return created?.id ?? null;
  } catch (err) {
    console.error('[reasons:criar-erro]', err.response?.data ?? err.message);
    return null;
  }
}

async function mapToExternalFormat(ticketPayload) {
  const { ticket } = ticketPayload;

  const reasonId = await resolveReasonId(ticket.type, ticket.message.description, ticket.message.rawText);

  return {
    titulo: buildTitle(ticket.type, ticket.message.description),
    descricao: ticket.message.rawText,
    priority: config.supabase.priorityByType[ticket.type] ?? 'media',
    client_id: ticket.metadata.clientId ?? null,
    reason_id: reasonId,
    sla_hours: config.supabase.slaHours,
    sla_unit: 'hours',
  };
}

/**
 * Abre um chamado via POST /functions/v1/abrir-chamado, autenticando com o
 * Bearer token da conta de servico (login em supabaseAuth.getAccessToken).
 */
async function createTicket(ticketPayload) {
  const body = await mapToExternalFormat(ticketPayload);
  const accessToken = await getAccessToken();

  const response = await client.post('/functions/v1/abrir-chamado', body, {
    headers: {
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = response.data ?? {};
  return {
    success: true,
    ticketNumber: data.ticket_number ?? data.numero ?? data.id ?? data.ticket?.id ?? null,
    status: data.status ?? 'ABERTO',
    raw: data,
  };
}

module.exports = { createTicket, mapToExternalFormat, resolveReasonId };
