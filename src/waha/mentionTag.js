/**
 * Monta o texto "@<numero>" que o WhatsApp renderiza como mencao clicavel
 * quando o mesmo JID tambem e passado no array `mentions` de sendText.
 */
function mentionTag(jid) {
  const digits = (jid || '').replace(/@.*/, '').replace(/\D/g, '');
  return digits ? `@${digits}` : '';
}

module.exports = { mentionTag };
