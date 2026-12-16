/**
 * Normaliza o payload de evento "message" do WAHA em um objeto plano.
 * Referencia: https://waha.devlike.pro (webhooks -> event "message")
 *
 * Formato tipico recebido do WAHA:
 * {
 *   event: "message",
 *   session: "default",
 *   payload: {
 *     id: "true_5511999999999@c.us_ABCDEF123",
 *     timestamp: 1700000000,
 *     from: "5511999999999@c.us",
 *     fromMe: false,
 *     body: "SUPORTE: impressora do setor 3 nao liga",
 *     pushName: "Joao Silva",
 *     _data: { notifyName: "Joao Silva" }
 *   }
 * }
 */
/**
 * Extrai os JIDs mencionados na mensagem. O nome/formato do campo varia
 * conforme o engine do WAHA (WEBJS, NOWEB/Baileys), entao tentamos os
 * caminhos mais comuns antes de desistir (retorna []).
 */
function extractMentionedIds(payload) {
  const candidates = [
    payload.mentionedIds,
    payload._data?.mentionedJidList,
    payload._data?.contextInfo?.mentionedJid,
    payload._data?.message?.extendedTextMessage?.contextInfo?.mentionedJid,
  ];

  return candidates.find((c) => Array.isArray(c) && c.length > 0) ?? [];
}

/**
 * WEBJS/whatsapp-web.js renderiza mencoes no corpo da mensagem como texto
 * literal "@<numero-ou-lid>" (ex.: "@31474124345362"). Extraimos esses
 * numeros como fallback, ja que o campo mentionedIds do WAHA nem sempre
 * chega preenchido no payload do webhook.
 */
function extractTextMentions(body) {
  const matches = body.matchAll(/@(\d{5,20})/g);
  return Array.from(matches, (m) => m[1]);
}

function extractWahaMessage(webhookBody) {
  const payload = webhookBody?.payload ?? {};

  if (webhookBody?.event !== 'message' || payload.fromMe) {
    return null;
  }

  const rawFrom = payload.from ?? '';
  const phone = rawFrom.replace(/@c\.us$|@g\.us$|@lid$/i, '');

  // Em mensagens de GRUPO, "from" e o JID do grupo e quem realmente mandou a
  // mensagem vem em "participant" (campo usado pelo engine WEBJS do WAHA -
  // "author" e o nome do campo em outras libs/versoes, mantido como fallback).
  // Em conversa 1:1 nao existe participant/author -> o remetente e o proprio "from".
  const authorRaw =
    payload.participant ??
    payload.author ??
    payload._data?.id?.participant?._serialized ??
    payload._data?.author?._serialized ??
    null;
  const requesterId = typeof authorRaw === 'string' ? authorRaw : rawFrom;

  const notifyName = payload._data?.notifyName ?? payload.pushName ?? null;

  const body = (payload.body ?? '').trim();
  if (!body) {
    return null;
  }

  return {
    session: webhookBody?.session ?? null,
    messageId: payload.id ?? null,
    timestamp: payload.timestamp ?? null,
    waId: rawFrom,
    phone,
    requesterId,
    requesterName: notifyName,
    rawText: body,
    mentionedIds: [...extractMentionedIds(payload), ...extractTextMentions(body)],
  };
}

module.exports = { extractWahaMessage };
