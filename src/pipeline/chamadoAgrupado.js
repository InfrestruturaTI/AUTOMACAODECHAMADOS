const { mentionTag } = require('../waha/mentionTag');

/**
 * Uma mensagem = UM chamado, mesmo quando ela pede varias coisas.
 *
 * Antes cada pedido extraido virava um chamado proprio: a lista de ajustes de
 * cardapio do Caminito Asa Sul (02/10) abriu 18 chamados (#5188 a #5205) e 18
 * avisos no grupo. O time trata aquilo como um servico so - 18 chamados
 * multiplicam triagem, atribuicao e fechamento sem nenhum ganho.
 */

// O titulo e o que aparece nas listagens do sistema de chamados. Emendar 18
// frases ali deixa a lista ilegivel; o texto completo vai no corpo.
const TAMANHO_MAX_TITULO = 150;

function tituloDoChamado(descricoes) {
  if (descricoes.length === 1) return descricoes[0].slice(0, 200);

  const visiveis = [];
  let tamanho = 0;
  for (const d of descricoes) {
    if (visiveis.length >= 2 || tamanho + d.length > TAMANHO_MAX_TITULO) break;
    visiveis.push(d);
    tamanho += d.length + 2;
  }
  // Primeiro pedido maior que o limite inteiro: corta, mas nao fica sem titulo.
  if (visiveis.length === 0) visiveis.push(descricoes[0].slice(0, TAMANHO_MAX_TITULO));

  const restantes = descricoes.length - visiveis.length;
  if (restantes <= 0) return visiveis.join('; ');
  return `${visiveis.join('; ')} (+${restantes} ${restantes === 1 ? 'item' : 'itens'})`;
}

/**
 * Confirmacao no grupo.
 *
 * Com mais de um pedido, o assunto vira lista: e assim que o grupo confere se o
 * bot entendeu todos os itens - mesma razao pela qual a confirmacao de pausa ja
 * repete os itens de volta.
 *
 * `results` tem mais de um item so nos grupos CP/NZ, onde o mesmo chamado e
 * aberto para as duas lojas do endereco.
 */
function buildChamadoMessage({ descricoes, results, extracted }) {
  const tag = mentionTag(extracted.requesterId);
  const plural = results.length > 1;
  const artigo = plural ? 'os' : 'o';
  const saudacao = tag ? `${tag}, ${artigo}` : plural ? 'Os' : 'O';
  const numeroLines = results
    .map((r) => `Número: #${r.ticketNumber ?? 'N/A'}${plural ? ` (${r.store.name})` : ''}`)
    .join('\n');
  const chamadoWord = plural ? 'chamados' : 'chamado';
  const verbo = plural ? 'foram abertos' : 'foi aberto';

  const assunto =
    descricoes.length === 1
      ? `Assunto: ${descricoes[0]}`
      : [`Assunto (${descricoes.length} itens):`, ...descricoes.map((d) => `• ${d}`)].join('\n');

  const text =
    `📌 Novo Chamado na Fila\n\n` +
    `${assunto}\n\n` +
    `${numeroLines}\n\n` +
    `${saudacao} ${chamadoWord} ${verbo} com sucesso. Em breve o problema será analisado para que seja resolvido o quanto antes.`;

  return { text, mentions: tag ? [extracted.requesterId] : [] };
}

module.exports = { tituloDoChamado, buildChamadoMessage, TAMANHO_MAX_TITULO };
