const config = require('../config');
const { bloquearProduto, desbloquearProduto } = require('./client');
const { buscarItens } = require('./buscarItens');

/**
 * Catalogo por loja (chave = clientId da loja, o mesmo UUID de
 * storeMapping.js/Supabase). Uma loja sem entrada aqui simplesmente nunca
 * acha item nenhum - cai no mesmo "desligado" de nao ter credencial.
 */
const CATALOGOS_POR_LOJA = {
  'f7098900-a0b4-47b1-b63b-fc6d31a1d73f': require('./catalogo/nazo-asa-sul'), // Nazo Asa Sul
};

/** Loja configurada (credencial + catalogo), ou null se ainda nao estiver. */
function configDaLoja(clientId) {
  const credenciais = config.eped.porLoja[clientId];
  const catalogo = CATALOGOS_POR_LOJA[clientId];
  if (!credenciais?.nomeCliente || !credenciais?.clientId || !credenciais?.clientSecret) return null;
  if (!catalogo) return null;
  return { credenciais, catalogo };
}

/**
 * `nomesItens` e uma LISTA (um pedido de pausa vem com varios pratos numa
 * mensagem so - ver server.js). Cada nome e buscado no catalogo SEPARADAMENTE
 * - buscarItens exige que todo token bata numa UNICA descricao, entao jogar
 * "jyo salmao, jyo brule, combinado tradicional" inteiro pra ela nunca acha
 * nada (nenhuma descricao do catalogo tem as palavras dos tres pratos juntas).
 * Caso real, 08/12: pausa de 9 itens da Nazo Asa Sul não bloqueou nenhum no
 * ePed por causa disso - nao era (so) grafia errada, era passar a lista
 * inteira como se fosse um nome so.
 */
async function executar(acao, clientId, nomesItens) {
  const cfg = configDaLoja(clientId);
  // Loja sem integracao ainda - no-op silencioso, quem chama trata como
  // "ePed nao configurado pra essa loja" e nao mexe na mensagem de confirmacao.
  if (!cfg) return null;

  const chamar = acao === 'bloqueio' ? bloquearProduto : desbloquearProduto;
  const vistos = new Set(); // evita bloquear/desbloquear o mesmo codigo 2x quando 2 nomes da lista acham o mesmo produto
  const resultados = [];
  let encontrados = 0;

  for (const nomeItem of nomesItens) {
    const achados = buscarItens(nomeItem, cfg.catalogo);
    encontrados += achados.length;
    for (const produto of achados) {
      if (vistos.has(produto.codigo)) continue;
      vistos.add(produto.codigo);
      try {
        await chamar(cfg.credenciais, {
          codigo: produto.codigo,
          modulo: cfg.credenciais.modulo,
          combo: produto.combo,
        });
        resultados.push({ ...produto, ok: true });
      } catch (err) {
        resultados.push({ ...produto, ok: false, erro: err.response?.data ?? err.message });
      }
    }
  }

  return { tentativa: true, encontrados, resultados };
}

/**
 * Tenta bloquear, no ePed, todo codigo do catalogo que bate com algum nome de
 * `nomesItens`. Devolve null se a loja nao tem integracao configurada (caso
 * normal hoje, fora da Nazo Asa Sul) - nesse caso nao fizemos chamada nenhuma.
 */
function pausarAutomaticamente(clientId, nomesItens) {
  return executar('bloqueio', clientId, nomesItens);
}

/** Mesma coisa, desbloqueando. */
function despausarAutomaticamente(clientId, nomesItens) {
  return executar('desbloqueio', clientId, nomesItens);
}

module.exports = { pausarAutomaticamente, despausarAutomaticamente };
