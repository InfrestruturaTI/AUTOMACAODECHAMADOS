const TICKET_TYPES = {
  SUPORTE: 'SUPORTE',
  PAUSA_MATERIAL: 'PAUSA_MATERIAL',
  DESPAUSA_MATERIAL: 'DESPAUSA_MATERIAL',
};

// Ordem importa: "despausa" precisa ser testado antes de "pausa" (senao "despausa" tambem casaria com /pausa/)
//
// As alternativas cobrem as CONJUGACOES usadas no grupo, nao so a forma base:
// o padrao antigo (`despausa`, `pausa(r)?`) exigia \b logo depois da palavra e
// por isso NAO casava com "despausaR" - "Pode despausar o Salmao" caia como
// "nenhuma intencao" e o pedido era simplesmente ignorado.
const VERB_ENDINGS = '(?:a|ar|ando|e|em|ei|ou)';
const RULES = [
  {
    type: TICKET_TYPES.DESPAUSA_MATERIAL,
    pattern: new RegExp(
      `\\b(?:des-?paus${VERB_ENDINGS}|reativ${VERB_ENDINGS}|retom${VERB_ENDINGS}|reinici${VERB_ENDINGS}|ativ${VERB_ENDINGS})\\b`,
      'i'
    ),
  },
  {
    type: TICKET_TYPES.PAUSA_MATERIAL,
    pattern: new RegExp(`\\b(?:paus${VERB_ENDINGS}|desativ${VERB_ENDINGS})\\b`, 'i'),
  },
  {
    type: TICKET_TYPES.SUPORTE,
    pattern: /\b(suporte|ajuda|ajudar|problema|defeito|erro|trava(ndo|do)?|travou|caiu|quebrou|nao funciona)\b/i,
  },
];

// Prefixos de comando comuns a serem removidos do inicio da descricao.
// O \b depois do verbo e obrigatorio: sem ele a alternancia para na primeira
// terminacao que serve ("despausa" dentro de "despausar") e sobra a letra solta
// no comeco do item ("despausar o Salmao" -> "r o Salmao").
const COMMAND_PREFIX = new RegExp(
  `^(?:suporte|ajuda|des-?paus${VERB_ENDINGS}|paus${VERB_ENDINGS}|reativ${VERB_ENDINGS}|ativ${VERB_ENDINGS}|desativ${VERB_ENDINGS})\\b\\s*[:\\-–]?\\s*`,
  'i'
);

const DIACRITICS_RANGE = new RegExp('[\\u0300-\\u036f]', 'g');

function normalize(text) {
  return text
    .normalize('NFD')
    .replace(DIACRITICS_RANGE, '')
    .toLowerCase();
}

/**
 * Classifica o texto da mensagem em um dos tipos de chamado suportados.
 * Retorna null quando a mensagem nao corresponde a nenhuma intencao conhecida (ignorar).
 */
function classifyMessage(rawText) {
  const normalized = normalize(rawText);

  const matched = RULES.find((rule) => rule.pattern.test(normalized));
  if (!matched) {
    return null;
  }

  // A palavra-chave costuma vir depois de saudacao/mencao (ex.: "Bom dia @x\n\nDespausa...").
  // Usamos a posicao dela no texto original (sem diacriticos, entao o indice bate) para
  // cortar so a partir dali, e so então removemos o prefixo de comando.
  const rawMatch = matched.pattern.exec(rawText);
  const actionText = rawMatch ? rawText.slice(rawMatch.index) : rawText;
  const description = actionText.replace(COMMAND_PREFIX, '').trim() || actionText.trim();

  return {
    type: matched.type,
    description,
  };
}

module.exports = { classifyMessage, TICKET_TYPES };
