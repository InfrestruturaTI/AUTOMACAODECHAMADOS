/**
 * Filtra a lista de destinos pelo que foi marcado no painel.
 *
 * A selecao nunca define os destinos sozinha - ela so RESTRINGE uma lista que o
 * servidor ja montou. Se o id marcado nao estiver nessa lista, e erro, nao
 * envio: aceitar id solto vindo do navegador seria transformar qualquer botao
 * do painel num "mande o que quiser pra qualquer grupo".
 *
 * Sem selecao (null/undefined) vale a lista inteira - e o comportamento que os
 * botoes tinham antes de existir marcacao.
 */
/** Erro de selecao invalida - vira 400 na API, nao 502. */
function erroDeSelecao(mensagem) {
  const err = new Error(mensagem);
  err.codigo = 'selecao';
  return err;
}

function selecionarGrupos(disponiveis, ids, rotulo = 'destinos') {
  if (ids === null || ids === undefined) return disponiveis;

  if (!Array.isArray(ids)) {
    throw erroDeSelecao(`A selecao de ${rotulo} precisa ser uma lista.`);
  }

  const pedidos = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))];
  if (pedidos.length === 0) {
    throw erroDeSelecao(`Marque pelo menos um grupo em ${rotulo}.`);
  }

  const porId = new Map(disponiveis.map((g) => [g.id, g]));
  const desconhecidos = pedidos.filter((id) => !porId.has(id));
  if (desconhecidos.length > 0) {
    throw erroDeSelecao(`Grupo fora da lista de ${rotulo}: ${desconhecidos.join(', ')}`);
  }

  // Mantem a ordem da lista original: e a ordem que a pessoa viu na tela.
  return disponiveis.filter((g) => pedidos.includes(g.id));
}

module.exports = { selecionarGrupos };
