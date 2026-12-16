const ALL_CHANNELS = ['Tablet', 'iFood', '99 Food', 'Salão'];

const CHANNEL_PATTERNS = [
  { channel: 'Tablet', pattern: /\btablet(s)?\b/i },
  { channel: 'iFood', pattern: /\bi ?food\b/i },
  { channel: '99 Food', pattern: /\b99 ?food\b/i },
  { channel: 'Salão', pattern: /\bsal(a|ã)o\b/i },
];

/**
 * Extrai os canais citados na mensagem (Tablet/iFood/99 Food/Salao). Se
 * nenhum for mencionado, assume todos os canais (decisao do time: melhor
 * pausar em todos do que deixar vendendo um item sem estoque em algum deles).
 */
function parseChannels(rawText) {
  const found = CHANNEL_PATTERNS.filter((c) => c.pattern.test(rawText)).map((c) => c.channel);
  return found.length > 0 ? found : [...ALL_CHANNELS];
}

module.exports = { parseChannels, ALL_CHANNELS };
