const { normalize, tokenize } = require('../pipeline/shortlistReasons');

const AUTO_SUFFIX = ' (motivo automático - revisar)';

// Palavras que, sozinhas, nao descrevem problema nenhum. O catalogo real ficou
// com motivos cadastrados como "erro", "erro?", "ajuda" e "é @31474124345362" -
// todos gerados por descricoes assim.
const EMPTY_WORDS = new Set([
  'erro', 'erros', 'problema', 'problemas', 'ajuda', 'ajudar', 'suporte', 'duvida',
  'bug', 'falha', 'defeito', 'urgente', 'socorro', 'favor', 'verificar', 'olhar',
  'resolver', 'conferir', 'checar', 'ver', 'nada', 'teste',
]);

/**
 * Um cadastro novo de motivo so se justifica se a descricao realmente
 * identificar um problema. Sem esse filtro, toda mensagem vaga virava um motivo
 * permanente no catalogo ("erro", "ajuda", "é @31474124345362"), que depois
 * aparecia como candidato pra IA e contaminava os chamados seguintes.
 */
function isDescriptive(description) {
  const text = (description || '').trim();
  if (text.length < 8) return false;

  // Sobrou so a mencao ao bot / numeros.
  if (!/[a-zà-ú]{3}/i.test(text.replace(/@\d+/g, ''))) return false;

  const tokens = tokenize(text);
  const meaningful = tokens.filter((t) => !EMPTY_WORDS.has(t));

  // Precisa de pelo menos 2 palavras que digam algo ("impressora" + "imprime"),
  // senao nao da pra distinguir de um motivo que ja existe.
  return meaningful.length >= 2;
}

/**
 * Procura um motivo ja cadastrado equivalente ao titulo que estamos a ponto de
 * criar. Compara ignorando caixa, acento, pontuacao e o sufixo de
 * "(motivo automático - revisar)" - foi assim que "sistema dos tablets",
 * "erro", "erro?" e "desconto da PO MÍDIA" entraram DUPLICADOS no catalogo: a
 * segunda mensagem parecida nao casava na IA e cadastrava de novo.
 */
function findEquivalent(description, reasons) {
  const key = (text) =>
    normalize(text)
      .replace(/\(motivo automatico - revisar\)/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const target = key(description);
  if (!target) return null;

  return (reasons ?? []).find((r) => key(r.title) === target) ?? null;
}

module.exports = { isDescriptive, findEquivalent, AUTO_SUFFIX };
