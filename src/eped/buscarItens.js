/**
 * Acha, num catalogo, todas as entradas cuja descricao bate com um nome livre
 * ("harumaki de camarão", vindo do classificador de WhatsApp).
 *
 * Um prato pode ter VARIAS entradas no catalogo - avulso, combo (C/S) e
 * rodizio (-R), ver conversa de 04/12 sobre "Harumaki de camarão" (4 codigos
 * diferentes). Por isso isto devolve uma LISTA, nao um item so - e quem
 * chama (integracao.js) pausa/despausa todas as que achar, do jeito que o
 * time pediu ("desbloqueia todos").
 *
 * Match por TOKEN, nao por substring direta: a descricao do catalogo tem
 * prefixos/sufixos (C/S, "1un - R", "- M", "- EV") que uma substring inteira
 * nunca bateria. Em vez disso, todo token significativo do nome livre precisa
 * aparecer em algum lugar da descricao.
 */

const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'a', 'o', 'um', 'uma']);

// Grafias alternativas vistas em pedidos reais que a distancia de edicao (ver
// tokenBate) nao cobre - diferenca grande demais pra 1-2 letras, ou abreviacao
// (nao erro de digitacao). Caso real, 08/12: "Jyo salmon"/"Jyo atun" (grafia
// espanhola, comum no time por causa das unidades Caminito) e "qj" (abreviando
// "queijo") nao acharam nada no catalogo - a pausa automatica desistia
// silenciosamente e o item ficava a venda ate alguem reparar e abrir chamado.
const SINONIMOS = {
  salmon: 'salmao',
  atun: 'atum',
  qj: 'queijo',
};

function normalizar(texto) {
  return String(texto)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas diacriticas combinantes)
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ') // pontuacao vira espaco
    .replace(/\s+/g, ' ')
    .trim();
}

function tokensSignificativos(texto) {
  return normalizar(texto)
    .split(' ')
    .filter((t) => t.length >= 2 && !PARADAS.has(t))
    .map((t) => SINONIMOS[t] || t);
}

/** Distancia de edicao classica (insercao/remocao/substituicao, custo 1). */
function distanciaLevenshtein(a, b) {
  const linhas = a.length;
  const colunas = b.length;
  const dp = Array.from({ length: linhas + 1 }, () => new Array(colunas + 1).fill(0));
  for (let i = 0; i <= linhas; i++) dp[i][0] = i;
  for (let j = 0; j <= colunas; j++) dp[0][j] = j;
  for (let i = 1; i <= linhas; i++) {
    for (let j = 1; j <= colunas; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + custo);
    }
  }
  return dp[linhas][colunas];
}

/**
 * Um token "bate" se aparece como substring direta (comportamento original -
 * cobre prefixo/sufixo do catalogo tipo "C/S", "1un - R") OU se alguma
 * palavra da descricao esta a distancia de edicao <=1 dele. So entra na
 * segunda regra token com 4+ letras, pra token curto (ex.: "jyo") nao casar
 * por coincidencia com qualquer palavra parecida. Cobre erro de digitacao
 * ("coanho" por "coalho") e plural/singular ("combinados" por "combinado") -
 * caso real, 08/12, ver SINONIMOS acima pro resto.
 */
function tokenBate(token, descNormalizada) {
  if (descNormalizada.includes(token)) return true;
  if (token.length < 4) return false;
  return descNormalizada.split(' ').some((palavra) => distanciaLevenshtein(token, palavra) <= 1);
}

/**
 * @param {string} nomeLivre texto como veio do classificador ("harumaki de camarão")
 * @param {Array<{codigo, descricao, combo}>} catalogo
 * @returns {Array<{codigo, descricao, combo}>} todas as entradas que batem, sem duplicar
 */
function buscarItens(nomeLivre, catalogo) {
  const tokens = tokensSignificativos(nomeLivre);
  if (tokens.length === 0) return [];

  const achados = [];
  const vistos = new Set();
  for (const entrada of catalogo) {
    const descNormalizada = normalizar(entrada.descricao);
    const bateTodos = tokens.every((t) => tokenBate(t, descNormalizada));
    if (bateTodos && !vistos.has(entrada.codigo)) {
      vistos.add(entrada.codigo);
      achados.push(entrada);
    }
  }
  return achados;
}

module.exports = { buscarItens, normalizar, tokensSignificativos };
