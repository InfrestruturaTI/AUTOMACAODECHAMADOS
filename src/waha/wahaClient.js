const axios = require('axios');
const config = require('../config');

// 30s, e nao 10s: quando o WAHA esta ocupado (uma extracao de periodo lendo
// historico, por exemplo) o `getMyLid` estourava em 10s e voltava null. Sem o
// LID, NENHUMA mencao casa e o bot ignora todos os pedidos das lojas - foi
// exatamente esse o modo de falha que deixou a automacao muda por dias.
// Esperar mais e muito melhor que responder "nao e comigo".
const client = axios.create({
  baseURL: config.waha.baseUrl,
  timeout: 30000,
  headers: config.waha.apiKey ? { 'X-Api-Key': config.waha.apiKey } : {},
});

/**
 * Envia uma mensagem de texto de volta ao solicitante via WAHA.
 * https://waha.devlike.pro -> POST /api/sendText
 * `mentions` (opcional) e uma lista de JIDs (ex.: "5511999999999@c.us") para
 * o WhatsApp renderizar como mencao clicavel - o texto deve conter "@<numero>"
 * correspondente para cada JID mencionado.
 */
async function sendText(chatId, text, mentions = []) {
  await client.post('/api/sendText', {
    session: config.waha.session,
    chatId,
    text,
    ...(mentions.length > 0 ? { mentions } : {}),
  });
}

let cachedMe = null;
let cachedAt = 0;
const ME_CACHE_MS = 5 * 60 * 1000;

/**
 * Retorna a identidade (id/lid) da propria sessao do WAHA, usada para saber
 * quais JIDs contam como "o numero foi mencionado". Cacheado por 5 minutos
 * porque raramente muda e evita bater na API do WAHA a cada mensagem.
 */
async function getMe() {
  if (cachedMe && Date.now() - cachedAt < ME_CACHE_MS) {
    return cachedMe;
  }

  const response = await client.get(`/api/sessions/${config.waha.session}`);
  cachedMe = response.data?.me ?? null;
  cachedAt = Date.now();
  return cachedMe;
}

let cachedLid = null;
let cachedLidAt = 0;

/**
 * O LID do proprio bot - o identificador opaco (ex.: "31474124345362@lid") com
 * que o WhatsApp representa a conta nas mencoes de grupo. E o unico alvo que
 * casa com o que chega no webhook: quem marca o bot num grupo gera um @lid, e
 * nunca o numero de telefone.
 *
 * Existe porque o WAHA PAROU DE MANDAR `me.lid` (versao 2026.8.1, engine WEBJS:
 * `/api/sessions/<sessao>` devolve so `me.id`). Como o unico outro alvo era o
 * telefone do .env, nenhuma mencao casava mais e o bot ignorou TODOS os pedidos
 * dos grupos por dias, sem erro nenhum no log - as mensagens so iam pro log de
 * chamadas como "no_mention".
 *
 * O `check-exists` resolve o telefone pro LID atual, entao isso continua
 * funcionando se a conta for repareada e ganhar um LID novo. Cacheado junto com
 * o `me` (mesma janela, mesma invalidacao na reconexao).
 */
async function getMyLid() {
  if (cachedLid && Date.now() - cachedLidAt < ME_CACHE_MS) {
    return cachedLid;
  }

  const me = await getMe().catch(() => null);
  // O telefone do .env e o plano B: se a sessao nao responder o `me`, ainda da
  // pra resolver o LID a partir do numero configurado.
  const phone = (me?.id ?? config.trigger.mentionNumber ?? '').replace(/\D/g, '');
  if (!phone) return null;

  const { data } = await client.get('/api/contacts/check-exists', {
    params: { phone, session: config.waha.session },
  });

  cachedLid = data?.chatId?.endsWith('@lid') ? data.chatId : null;
  cachedLidAt = Date.now();
  return cachedLid;
}

/**
 * Descarta o cache do getMe. Chamado quando a sessao reconecta: depois de reler
 * o QR o WhatsApp pode entregar um `lid` diferente, e o `me` velho faria a
 * deteccao de mencao falhar (o bot ignoraria todos os pedidos) pelos 5 minutos
 * seguintes.
 */
function invalidateMeCache() {
  cachedMe = null;
  cachedAt = 0;
  cachedLid = null;
  cachedLidAt = 0;
}

// Quanto tempo confiamos que a conversa segue desarquivada sem perguntar de
// novo. Generoso de proposito: o custo de errar e a conversa ficar arquivada
// ate a proxima mensagem depois da janela, e o custo de NAO errar e um dia de
// envios quebrados por rate limit.
const DESARQUIVADA_TTL_MS = 6 * 60 * 60 * 1000;
const desarquivadas = new Map();

function desarquivadaHaPouco(chatId) {
  const quando = desarquivadas.get(chatId);
  return quando != null && Date.now() - quando < DESARQUIVADA_TTL_MS;
}

function marcarDesarquivada(chatId) {
  // Limpa o que ja venceu antes de crescer: sao centenas de grupos e este
  // processo fica semanas no ar.
  if (desarquivadas.size > 500) {
    const agora = Date.now();
    for (const [id, quando] of desarquivadas) {
      if (agora - quando >= DESARQUIVADA_TTL_MS) desarquivadas.delete(id);
    }
  }
  desarquivadas.set(chatId, Date.now());
}

/**
 * Traz a conversa de volta pra vista: desarquiva e (opcionalmente) marca como
 * nao lida.
 *
 * Existe porque o WhatsApp NAO desarquiva sozinho quando chega mensagem (com
 * "manter conversas arquivadas" ligado, que e o padrao), e a notificacao de
 * mencao as vezes nem aparece. Resultado: pedido de loja passando batido. O
 * "nao lida" e o que faz a conversa continuar chamando atencao mesmo depois do
 * bot ja ter respondido - responder marca a conversa como lida no lado do bot.
 *
 * Nunca lanca: nao ver a conversa na lista e ruim, mas nao pode derrubar o
 * processamento do pedido em si.
 */
async function surfaceChat(chatId, { unread = true } = {}) {
  const session = config.waha.session;

  // Desarquivar e idempotente e a conversa NAO volta a arquivar sozinha - so
  // se alguem arquivar de novo na mao. Repetir a cada mensagem era de longe a
  // chamada mais frequente contra o WhatsApp (168 num grupo so, num dia), e em
  // 10/11 isso rendeu HTTP 429 no web.whatsapp.com: a sessao parou de carregar,
  // ficou presa em STARTING e TODO envio passou a falhar. O "nao lida" abaixo
  // continua sempre, porque esse o bot desfaz sozinho ao responder.
  if (!desarquivadaHaPouco(chatId)) {
    try {
      await client.post(`/api/${session}/chats/${encodeURIComponent(chatId)}/unarchive`, {});
      marcarDesarquivada(chatId);
    } catch (err) {
      console.warn('[waha:desarquivar-falhou]', chatId, err.response?.data ?? err.message);
    }
  }

  if (!unread) return;

  try {
    await client.post(`/api/${session}/chats/${encodeURIComponent(chatId)}/unread`, {});
  } catch (err) {
    console.warn('[waha:marcar-nao-lida-falhou]', chatId, err.response?.data ?? err.message);
  }
}

/**
 * Descobre o chatId real de um numero de telefone.
 *
 * NAO da pra montar "<numero>@c.us" na mao: o WhatsApp migrou contas pro formato
 * LID (identificador opaco, sem relacao com o telefone) e mandar mensagem pro
 * @c.us de uma conta migrada falha com "No LID for user". Esse endpoint devolve
 * o endereco certo, seja @c.us ou @lid.
 */
async function resolveChatId(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) throw new Error('Informe um numero de telefone.');

  const response = await client.get('/api/contacts/check-exists', {
    params: { phone: digits, session: config.waha.session },
  });

  if (response.data?.numberExists !== true) {
    throw new Error(`O numero ${phone} nao tem WhatsApp.`);
  }

  const chatId = response.data?.chatId;
  if (!chatId) throw new Error(`Nao consegui resolver o endereco de ${phone}.`);
  return chatId;
}

/**
 * Todas as conversas da sessao (grupos e contatos).
 *
 * Timeout proprio: a lista completa e pesada (algumas centenas de conversas) e
 * passa longe dos 10s do cliente padrao.
 */
async function listChats({ limit = 500 } = {}) {
  const { data } = await client.get(`/api/${config.waha.session}/chats`, {
    params: { limit },
    timeout: 120000,
  });
  return (Array.isArray(data) ? data : []).map((chat) => ({
    id: String(chat.id?._serialized ?? chat.id ?? ''),
    name: chat.name ?? chat.subject ?? '',
  }));
}

/**
 * Mensagens de uma conversa, opcionalmente so as posteriores a `desde`
 * (epoch em segundos).
 *
 * O filtro por data e o que torna a extracao viavel sob demanda: sem ele, cada
 * grupo devolve centenas de mensagens e a varredura leva minutos; com ele, os
 * grupos respondem em menos de 1s porque so trazem o dia pedido.
 */
async function fetchMessages(chatId, { limit = 200, desde = null, ate = null, timeoutMs = null } = {}) {
  const { data } = await client.get(`/api/${config.waha.session}/chats/${encodeURIComponent(chatId)}/messages`, {
    params: {
      limit,
      downloadMedia: false,
      ...(desde ? { 'filter.timestamp.gte': Math.floor(desde) } : {}),
      // `ate` fecha a janela do outro lado. E o que permite paginar pra tras
      // (cada pedido termina onde o anterior comecou) e ler um mes inteiro sem
      // esbarrar no limite por pedido.
      ...(ate ? { 'filter.timestamp.lte': Math.floor(ate) } : {}),
    },
    // Leitura funda nos grupos mais movimentados passa dos 60s - o timeout
    // acompanha o tamanho do pedido, senao justamente esses grupos (que sao os
    // que mais tem contagem) ficariam de fora. Leitura de periodo antigo e
    // ainda mais lenta e passa um `timeoutMs` proprio.
    timeout: timeoutMs ?? (limit > 200 ? 120000 : 60000),
  });
  return Array.isArray(data) ? data : [];
}

/** Estado da sessao no WAHA: STOPPED | STARTING | SCAN_QR_CODE | WORKING | FAILED. */
async function getSessionStatus() {
  const response = await client.get(`/api/sessions/${config.waha.session}`);
  return {
    status: response.data?.status ?? null,
    me: response.data?.me ?? null,
  };
}

async function restartSession() {
  await client.post(`/api/sessions/${config.waha.session}/restart`, {});
}

module.exports = {
  sendText,
  getMe,
  getMyLid,
  invalidateMeCache,
  resolveChatId,
  surfaceChat,
  listChats,
  fetchMessages,
  getSessionStatus,
  restartSession,
};
