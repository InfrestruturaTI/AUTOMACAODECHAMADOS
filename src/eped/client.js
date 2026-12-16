const axios = require('axios');

/**
 * Cliente do hub ePed (bloqueio/desbloqueio de produto).
 *
 * https://hub.eped.delivery/integracoes/<NOME_CLIENTE>/...
 *
 * Ao contrario do Supabase (uma conta de servico so, pra empresa inteira), o
 * ePed parece dar uma credencial POR LOJA: o token fica associado a loja
 * identificada pelas credenciais usadas no login (ver doc > "Autenticacao"),
 * e o `NOME_CLIENTE` na URL e "a pasta virtual correspondente ao cliente".
 *
 * Por isso este modulo NAO le credencial nenhuma do `config` global - cada
 * funcao recebe as credenciais da loja como parametro. Falta decidir (ainda
 * nao temos essa resposta) onde essas credenciais vao morar de verdade -
 * storeMapping.js, tabela no Supabase, ou outra coisa - mas seja qual for o
 * formato escolhido, o chamador so precisa montar este objeto:
 *
 *   { nomeCliente: 'XXXX', clientId: '...', clientSecret: '...' }
 *
 * TAMBEM EM ABERTO (ver conversa): o que cada valor de `modulo` significa, e
 * se existe um endpoint de busca/listagem de produto para resolver o
 * `codigo` a partir do nome do item (hoje o pipeline so tem texto livre,
 * nunca um codigo - ver src/pipeline). Sem essas duas respostas, NAO chame
 * bloquearProduto/desbloquearProduto com dados adivinhados.
 *
 * A DOC ESTA ERRADA NUM PONTO IMPORTANTE: ela manda enviar client_id/
 * client_secret/grant_type no BODY (x-www-form-urlencoded) e diz
 * explicitamente "nao envie esses parametros na URL". Testado na pratica
 * (04/12): enviar no body da sempre 400 generico, mesmo com credencial
 * certa - o servidor so aceita os tres campos como QUERY STRING na propria
 * URL. Confirmado tambem que o nome do cliente nao e o nome comercial da
 * marca ("nazo" nao existe) - e um slug proprio do ePed ("nazosushi" pra
 * Nazo Asa Sul) que so da pra confirmar testando ou perguntando ao ePed.
 */

const BASE_URL = 'https://hub.eped.delivery/integracoes';
const MARGEM_EXPIRACAO_MS = 60_000; // renova 1 min antes de vencer, igual supabaseAuth.js

// Um cache por loja (chave = nomeCliente), nao um unico global como no
// Supabase - cada loja tem o seu proprio token, com o seu proprio prazo.
const cacheToken = new Map();

function clienteHttp(nomeCliente) {
  return axios.create({ baseURL: `${BASE_URL}/${nomeCliente}` });
}

/**
 * Token de acesso da loja, reaproveitando o cache ate 1 min antes de vencer.
 * `expires_in` do ePed e 86400s (24h) - ver doc > "Gerar token de acesso".
 *
 * client_id/client_secret/grant_type vao na QUERY STRING, nao no body - ver
 * nota no topo do ficheiro. Body vazio mesmo sendo POST.
 */
async function obterToken({ nomeCliente, clientId, clientSecret }) {
  const emCache = cacheToken.get(nomeCliente);
  if (emCache && Date.now() < emCache.expiraEm) return emCache.token;

  const resposta = await clienteHttp(nomeCliente).post('/api/oauth/token', null, {
    params: {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
    },
  });

  const { access_token: token, expires_in: expiraEmSegundos = 86400 } = resposta.data;
  cacheToken.set(nomeCliente, {
    token,
    expiraEm: Date.now() + expiraEmSegundos * 1000 - MARGEM_EXPIRACAO_MS,
  });
  return token;
}

/**
 * Bloqueia OU desbloqueia um produto/combo - as duas rotas tem o mesmo corpo
 * e o mesmo formato de resposta (200 vazio em sucesso), so muda o caminho.
 *
 * A API nao devolve confirmacao nenhuma do que foi alterado (corpo vazio no
 * sucesso - ver doc > "Resposta de sucesso"). Quem chamar isto NAO deve
 * assumir que o item certo foi mesmo bloqueado so porque a chamada deu 200 -
 * precisa de um passo de conferencia a parte, do mesmo jeito que o PausaFast
 * confere as pausas do iFood depois de pausar.
 */
async function executarOperacao(acao, credenciais, { codigo, modulo, combo }) {
  const token = await obterToken(credenciais);
  await clienteHttp(credenciais.nomeCliente).post(
    `/api/produtos/${acao}`,
    { codigo, modulo, combo },
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

function bloquearProduto(credenciais, produto) {
  return executarOperacao('bloqueio', credenciais, produto);
}

function desbloquearProduto(credenciais, produto) {
  return executarOperacao('desbloqueio', credenciais, produto);
}

module.exports = { bloquearProduto, desbloquearProduto };
