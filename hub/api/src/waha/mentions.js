/**
 * Deteta mencoes de um numero/LID dentro de mensagens de GRUPO.
 *
 * Mesma logica da automacao da raiz (src/waha/extractPayload.js e
 * src/waha/mentions.js), duplicada aqui porque o Hub e uma imagem Docker a
 * parte - nao tem acesso ao resto do repositorio em tempo de execucao.
 */

/**
 * JIDs mencionados, conforme o campo estruturado do WAHA. O nome do campo
 * varia com o engine (WEBJS, NOWEB/Baileys), entao tentam-se os caminhos mais
 * comuns antes de desistir (devolve []).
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
 * O engine WEBJS renderiza a mencao no corpo da mensagem como texto literal
 * "@<numero-ou-lid>". Serve de reforco para quando o campo estruturado acima
 * nao vem preenchido no webhook.
 */
function extractTextMentions(texto) {
  return Array.from(String(texto).matchAll(/@(\d{5,20})/g), (m) => m[1]);
}

function onlyDigits(value) {
  return (value || '').replace(/\D/g, '');
}

/**
 * Algum dos alvos configurados (MENTION_TARGETS) foi @mencionado nesta
 * mensagem?
 *
 * Comparacao por igualdade exata (cobre LID) e, quando os dois lados parecem
 * telefone (>= 8 digitos), tambem pelos ultimos 8 digitos - tolera variacao
 * de DDI e o "9" extra dos celulares brasileiros.
 *
 * Ao contrario da automacao da raiz - la o alvo e obrigatorio -, aqui a lista
 * pode vir vazia: sem alvo configurado o recurso fica DESLIGADO (devolve
 * false), nunca "avisa de qualquer mencao a qualquer pessoa".
 */
function isTargetMentioned(mentionedIds, targets) {
  const targetDigitsList = (targets ?? []).map(onlyDigits).filter(Boolean);
  if (targetDigitsList.length === 0) return false;
  if (!Array.isArray(mentionedIds) || mentionedIds.length === 0) return false;

  return mentionedIds.some((id) => {
    const digits = onlyDigits(id);
    if (!digits) return false;

    return targetDigitsList.some(
      (target) =>
        digits === target ||
        (digits.length >= 8 && target.length >= 8 && digits.slice(-8) === target.slice(-8)),
    );
  });
}

module.exports = { extractMentionedIds, extractTextMentions, isTargetMentioned };
