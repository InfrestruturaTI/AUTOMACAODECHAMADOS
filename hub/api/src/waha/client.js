const axios = require('axios');
const config = require('../config');

// 30s e nao 10s: quando o WAHA esta ocupado (a automacao de grupos lendo
// historico, por exemplo) pedidos curtos estouravam em 10s.
const client = axios.create({
  baseURL: config.waha.baseUrl,
  timeout: 30000,
  headers: config.waha.apiKey ? { 'X-Api-Key': config.waha.apiKey } : {},
});

/**
 * POST /api/sendText -> devolve o id da mensagem criada no WhatsApp.
 * `replyTo` e o id de uma mensagem anterior; o WhatsApp desenha a citacao.
 */
async function sendText(chatId, text, { replyTo = null, mentions = [] } = {}) {
  const { data } = await client.post('/api/sendText', {
    session: config.waha.session,
    chatId,
    text,
    // Mencionar e DUAS coisas ao mesmo tempo: o "@<numero>" dentro do texto e
    // a lista de enderecos aqui. Sem a lista o WhatsApp mostra o numero cru e
    // nao avisa ninguem; sem o texto, a lista nao tem a que se agarrar.
    ...(mentions.length ? { mentions } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
  });
  return idDaResposta(data);
}

/** POST /api/sendFile - `url` tem de ser alcancavel pelo container do WAHA. */
async function sendFile(chatId, { url, mimetype, filename, caption, replyTo = null }) {
  const { data } = await client.post('/api/sendFile', {
    session: config.waha.session,
    chatId,
    file: { url, mimetype, filename },
    caption,
    ...(replyTo ? { reply_to: replyTo } : {}),
  });
  return idDaResposta(data);
}

/**
 * O formato do id varia com o engine do WAHA (string crua, `id`, ou
 * `id._serialized`) - normaliza aqui pra nao espalhar esse `??` pelo codigo.
 */
function idDaResposta(data) {
  const bruto = data?.id ?? data?.key?.id ?? null;
  if (!bruto) return null;
  return typeof bruto === 'string' ? bruto : (bruto._serialized ?? null);
}

/**
 * PUT /api/reaction - cola (ou retira) um emoji numa mensagem.
 * Emoji vazio retira, que e a convencao do proprio WhatsApp.
 */
async function sendReaction(messageId, emoji) {
  await client.put('/api/reaction', {
    session: config.waha.session,
    messageId,
    reaction: emoji ?? '',
  });
}

/** Marca a conversa como lida do lado do WhatsApp. */
async function sendSeen(chatId) {
  await client.post('/api/sendSeen', { session: config.waha.session, chatId });
}

/** "Digitando..." enquanto o atendente escreve. Nunca derruba o envio. */
async function startTyping(chatId) {
  await client.post('/api/startTyping', { session: config.waha.session, chatId }).catch(() => {});
}

async function stopTyping(chatId) {
  await client.post('/api/stopTyping', { session: config.waha.session, chatId }).catch(() => {});
}

/**
 * Descobre o endereco real de um numero.
 *
 * NAO da pra montar "<numero>@c.us" na mao: o WhatsApp migrou contas pro
 * formato LID (identificador opaco, sem relacao com o telefone) e enviar pro
 * @c.us de uma conta migrada falha com "No LID for user". So e preciso quando
 * o atendente INICIA a conversa - em resposta usamos o endereco que veio no
 * webhook e ja esta gravado em contacts.wa_chat_id.
 */
async function resolveChatId(phone) {
  const digitos = String(phone ?? '').replace(/\D/g, '');
  if (!digitos) throw new Error('Informe um numero de telefone.');

  const { data } = await client.get('/api/contacts/check-exists', {
    params: { phone: digitos, session: config.waha.session },
  });

  if (data?.numberExists !== true) {
    throw new Error(`O numero ${phone} nao tem WhatsApp.`);
  }
  if (!data?.chatId) {
    throw new Error(`Nao consegui resolver o endereco de ${phone}.`);
  }
  return data.chatId;
}

/**
 * Todas as conversas da sessao (grupos e contactos), so pra descobrir nomes
 * de grupo. Timeout proprio e generoso: a lista completa sao centenas de
 * conversas e passa longe dos 30s do cliente padrao.
 */
async function listChats({ limit = 500 } = {}) {
  const { data } = await client.get(`/api/${config.waha.session}/chats`, {
    params: { limit },
    timeout: 180000,
  });
  return (Array.isArray(data) ? data : []).map((chat) => ({
    id: String(chat.id?._serialized ?? chat.id ?? ''),
    name: chat.name ?? chat.subject ?? '',
  }));
}

/**
 * Foto de perfil de um endereco (contacto, grupo ou participante).
 *
 * Devolve uma URL ASSINADA do WhatsApp, que expira em poucas horas - por isso
 * quem chama tem de copiar o ficheiro, nunca guardar o endereco. null quando a
 * pessoa nao tem foto ou escondeu-a nas definicoes de privacidade.
 *
 * Timeout proprio e largo: o engine vai mesmo buscar a imagem ao WhatsApp e
 * passa facilmente dos 30s do cliente padrao.
 */
async function profilePicture(chatId) {
  const { data } = await client.get('/api/contacts/profile-picture', {
    params: { contactId: chatId, session: config.waha.session },
    timeout: 60000,
  });
  return data?.profilePictureURL ?? null;
}

/** STOPPED | STARTING | SCAN_QR_CODE | WORKING | FAILED */
async function getSessionStatus() {
  const { data } = await client.get(`/api/sessions/${config.waha.session}`);
  return { status: data?.status ?? null, me: data?.me ?? null };
}

module.exports = {
  sendText,
  sendFile,
  sendSeen,
  sendReaction,
  startTyping,
  stopTyping,
  resolveChatId,
  listChats,
  profilePicture,
  getSessionStatus,
};
