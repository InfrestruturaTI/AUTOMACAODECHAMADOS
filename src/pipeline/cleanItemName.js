// A mencao ao bot vem colada no pedido ("despausar o Salmao, por favor.
// @31474124345362") e, no caminho de fallback por regex, entrava dentro do nome
// do item gravado na sales_pauses.
const MENTION = /@\d{5,20}/g;
// [.,!?]* (nao [.,!]*) e sem \s* fixo entre o filler e a pontuacao: pedido real,
// 08/12, "por favor ?" (com espaco antes do "?") nao batia e o "?" ficava colado
// no nome do item, quebrando o casamento com o catalogo (ver buscarItens.js).
const TRAILING_FILLER = /\s*(por favor|pfv|obrigad[oa]s?|obg)[\s.,!?]*$/i;
const TRAILING_PUNCTUATION = /[\s.,;:!?-]+$/;
const CHANNEL_MENTION = /\b(d[oa]s?|n[oa]s?)?\s*(tablets?|i ?food|99 ?food|sal(a|ã)o)\b\.?/gi;
const DANGLING_CONJUNCTION = /\s*,?\s*\b(e|ou)\b\s*$/i;
const LEADING_ARTICLE = /^(o|a|os|as|do|da|dos|das|no|na)\s+/i;

/**
 * Limpa a descricao extraida pelo classificador para virar um nome de item
 * apresentavel (ex.: "SASHIMI APEROL dos tablets por favor." -> "SASHIMI APEROL").
 * Os canais/gentilezas removidos aqui ja sao tratados separadamente por
 * parseChannels. Remove mencoes a canal em qualquer posicao (nao so no fim),
 * para lidar com "camarao no ifood e no 99food" -> "camarao".
 */
function cleanItemName(description) {
  let text = description.replace(MENTION, ' ').replace(/\s+/g, ' ').trim();

  let changed = true;
  while (changed) {
    changed = false;
    const withoutFiller = text.replace(TRAILING_FILLER, '').trim();
    if (withoutFiller !== text) {
      text = withoutFiller;
      changed = true;
    }
  }

  text = text.replace(CHANNEL_MENTION, ' ').replace(/\s+/g, ' ').trim();

  changed = true;
  while (changed) {
    changed = false;
    const withoutConjunction = text.replace(DANGLING_CONJUNCTION, '').trim();
    if (withoutConjunction !== text) {
      text = withoutConjunction;
      changed = true;
    }
    const withoutFiller = text.replace(TRAILING_FILLER, '').trim();
    if (withoutFiller !== text) {
      text = withoutFiller;
      changed = true;
    }
  }

  text = text.replace(LEADING_ARTICLE, '').replace(TRAILING_PUNCTUATION, '').trim();

  return text || description.trim();
}

module.exports = { cleanItemName };
