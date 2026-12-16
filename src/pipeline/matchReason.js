const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'uns', 'umas', 'e', 'ou', 'com', 'sem', 'para', 'por', 'que', 'nao',
  'esta', 'estao', 'tem', 'ta', 'favor', 'pra', 'meu', 'minha', 'seu', 'sua',
]);

const DIACRITICS_RANGE = new RegExp('[\\u0300-\\u036f]', 'g');

function normalize(text) {
  return text.normalize('NFD').replace(DIACRITICS_RANGE, '').toLowerCase();
}

function tokenize(text) {
  return normalize(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/**
 * Tenta casar a descricao da mensagem com um motivo (reasons.title) ja
 * cadastrado no sistema, por sobreposicao de palavras significativas.
 * So aceita o melhor candidato se pelo menos 2 palavras do titulo do motivo
 * aparecerem na mensagem E isso cobrir >= 50% das palavras do titulo -
 * criterio conservador para nao categorizar chamados errado. Sem match
 * confiavel, retorna null (fica para triagem manual).
 */
function matchReason(description, reasons) {
  const descTokens = new Set(tokenize(description));
  if (descTokens.size === 0 || !Array.isArray(reasons)) return null;

  let best = null;
  let bestScore = 0;

  for (const reason of reasons) {
    const titleTokens = tokenize(reason.title);
    if (titleTokens.length === 0) continue;

    const overlap = titleTokens.filter((t) => descTokens.has(t)).length;
    const score = overlap / titleTokens.length;

    if (overlap >= 2 && score > bestScore) {
      bestScore = score;
      best = reason;
    }
  }

  return best && bestScore >= 0.5 ? best : null;
}

module.exports = { matchReason };
