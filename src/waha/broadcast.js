const { sendText, resolveChatId } = require('./wahaClient');
const { getSessionHealth } = require('./sessionWatchdog');
const { selecionarGrupos } = require('./selecionarGrupos');
const { GROUP_INFO } = require('../config/storeMapping');

// Intervalo entre mensagens. Disparar 15 mensagens de uma vez no mesmo segundo
// e comportamento classico de spam e pode fazer o WhatsApp derrubar o numero -
// justamente a sessao que a gente passou o dia consertando.
const DELAY_ENTRE_ENVIOS_MS = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mensagem padrao do disparo. Fica aqui como padrao, mas o painel manda o texto
// no corpo - da pra ajustar antes de enviar sem mexer em codigo.
const MENSAGEM_PADRAO =
  'Despausas realizadas, podem validar?\n\n' +
  'Aproveitando, poderiam enviar os itens que precisam ser pausados?';

// Numero usado pra testar a mensagem antes de disparar nos grupos.
const NUMERO_TESTE_PADRAO = '61992127911';

/**
 * Grupos mapeados que sao loja de verdade, com rotulo legivel.
 *
 * Grupo cujas lojas nao tem clientId nao e loja - e o grupo de teste usado no
 * desenvolvimento. Disparo pra cliente nao vai pra la.
 */
function listGroups() {
  return Object.entries(GROUP_INFO)
    .filter(([, info]) => info.stores.some((s) => s.clientId))
    .map(([id, info]) => ({
      id,
      label: info.stores.map((s) => s.name).join(' / '),
    }));
}

/**
 * Manda a mesma mensagem para todos os grupos mapeados, um por vez.
 *
 * Uma falha num grupo nao para os outros - se um grupo foi arquivado ou o bot
 * foi removido dele, o resto do disparo tem que seguir.
 */
async function broadcastToGroups(text, idsSelecionados = null) {
  // A selecao e conferida ANTES da sessao: "marque pelo menos um grupo" e erro
  // de quem pediu e vale com o WhatsApp no ar ou nao. Na ordem inversa, um
  // pedido invalido durante uma queda voltava como "WhatsApp desconectado" e
  // mandava a pessoa procurar problema no lugar errado.
  const grupos = selecionarGrupos(listGroups(), idsSelecionados, 'destinos');

  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - a mensagem nao seria entregue. Reconecte a sessao primeiro.');
  }
  const resultado = { total: grupos.length, enviados: [], falhas: [] };

  for (let i = 0; i < grupos.length; i += 1) {
    const grupo = grupos[i];

    try {
      await sendText(grupo.id, text);
      resultado.enviados.push(grupo.label);
      console.log(`[broadcast:enviado] ${grupo.label}`);
    } catch (err) {
      const erro = err.response?.data ?? err.message;
      console.error(`[broadcast:falha] ${grupo.label}`, erro);
      resultado.falhas.push({
        label: grupo.label,
        erro: typeof erro === 'string' ? erro : JSON.stringify(erro),
      });
    }

    if (i < grupos.length - 1) await sleep(DELAY_ENTRE_ENVIOS_MS);
  }

  return resultado;
}

/** Numero brasileiro sem DDI (10 ou 11 digitos) recebe o 55 na frente. */
function comDDI(numero) {
  const digitos = String(numero ?? '').replace(/\D/g, '');
  if (!digitos) throw new Error('Informe um numero de telefone.');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if (digitos.length < 12) throw new Error(`Numero "${numero}" parece incompleto.`);
  return digitos;
}

/**
 * Manda a mensagem para UM numero, pra conferir o texto antes de disparar nos 15
 * grupos. Disparo em grupo de trabalho nao tem desfazer - testar antes e barato.
 *
 * O endereco vem do proprio WhatsApp (resolveChatId), nao de "<numero>@c.us"
 * montado na mao: contas migradas pro formato LID recusam o @c.us com
 * "No LID for user".
 */
async function sendTestMessage({ numero, mensagem }) {
  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - a mensagem nao seria entregue.');
  }

  const chatId = await resolveChatId(comDDI(numero));
  await sendText(chatId, mensagem);
  console.log(`[broadcast:teste-enviado] ${numero} -> ${chatId}`);
  return { chatId };
}

module.exports = {
  listGroups,
  broadcastToGroups,
  sendTestMessage,
  MENSAGEM_PADRAO,
  NUMERO_TESTE_PADRAO,
};
