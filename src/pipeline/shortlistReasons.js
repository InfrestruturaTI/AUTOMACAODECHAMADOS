const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'uns', 'umas', 'e', 'ou', 'com', 'sem', 'para', 'por', 'que', 'nao',
  'esta', 'estao', 'tem', 'ta', 'favor', 'pra', 'meu', 'minha', 'seu', 'sua',
  'ao', 'aos', 'as', 'the', 'ser', 'foi', 'esse', 'essa', 'isso', 'aqui', 'agora',
  'motivo', 'automatico', 'revisar',
]);

const DIACRITICS_RANGE = new RegExp('[\\u0300-\\u036f]', 'g');

function normalize(text) {
  return (text || '').normalize('NFD').replace(DIACRITICS_RANGE, '').toLowerCase();
}

function tokenize(text) {
  return normalize(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function trigrams(text) {
  const clean = normalize(text).replace(/[^a-z0-9]/g, '');
  const set = new Set();
  for (let i = 0; i < clean.length - 2; i += 1) set.add(clean.slice(i, i + 3));
  return set;
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * Duas palavras "da mesma familia" para efeito de busca: cobre conjugacao e
 * plural sem precisar de um stemmer de verdade ("imprimindo"/"imprimir",
 * "fecha"/"fechar", "tablet"/"tablets").
 */
function sameFamily(a, b) {
  if (a === b) return true;
  const prefix = Math.min(a.length, b.length) <= 5 ? 3 : 4;
  return a.slice(0, prefix) === b.slice(0, prefix);
}

/**
 * Reduz o catalogo de motivos aos N candidatos mais parecidos com o problema
 * relatado, ANTES de mandar pra IA escolher.
 *
 * Isso existe por causa do rate limit: o catalogo real tem ~265 motivos e
 * mandar todos custava ~2.950 tokens por chamado, contra um teto de 8.000
 * tokens/MINUTO no tier gratuito da Groq. Bastavam 2-3 chamados no mesmo minuto
 * pra estourar - e um 429 fazia o sistema desistir e CRIAR um motivo novo, o que
 * inflava o catalogo e piorava o proximo prompt. Com o recorte, a chamada cai
 * pra ~400 tokens e a IA ainda ve os candidatos que importam.
 *
 * Criterio de recall (nao de precisao): e melhor mandar 30 candidatos frouxos e
 * deixar a IA decidir do que arriscar cortar o motivo certo aqui.
 */
function shortlistReasons(description, reasons, limit = 30) {
  if (!Array.isArray(reasons)) return [];
  if (reasons.length <= limit) return reasons;

  const descTokens = tokenize(description);
  const descTrigrams = trigrams(description);
  if (descTokens.length === 0 && descTrigrams.size === 0) return reasons.slice(0, limit);

  const scored = reasons.map((reason) => {
    const titleTokens = tokenize(reason.title);
    const family = descTokens.filter((d) => titleTokens.some((t) => sameFamily(d, t))).length;

    // Cobertura nos dois sentidos: "internet" (1 palavra) precisa achar
    // "Sem acesso a internet", e "KDS 2 do sushi travado" precisa achar "KDS travado".
    const coverDesc = descTokens.length ? family / descTokens.length : 0;
    const coverTitle = titleTokens.length ? family / titleTokens.length : 0;

    return {
      reason,
      score: 2 * coverDesc + 1.5 * coverTitle + jaccard(descTrigrams, trigrams(reason.title)),
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.reason);
}

module.exports = { shortlistReasons, normalize, tokenize };
