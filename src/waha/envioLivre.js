const { sendText, listChats } = require('./wahaClient');
const { getSessionHealth } = require('./sessionWatchdog');
const { selecionarGrupos } = require('./selecionarGrupos');

/**
 * ENVIO AVULSO.
 *
 * Os outros botoes do painel tem texto e destino fixos (despausa, contagem,
 * plantao). Este nao tem nenhum dos dois: e pra mensagem do dia a dia - "so
 * pros Nazo", "so pro SIG", um aviso pontual - que antes so dava pra mandar
 * abrindo grupo por grupo no WhatsApp.
 *
 * Por isso a lista aqui e TODOS os grupos da sessao, e nao os mapeados: o aviso
 * pode precisar ir pra um grupo que a automacao nem atende.
 */

// Mesmo ritmo do plantao: irregular de proposito. Disparo ritmado e o que o
// WhatsApp le como robo, e aqui a lista pode passar de 50 grupos.
const DELAY_MIN_MS = 3000;
const DELAY_MAX_MS = 6000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let cache = null;
let cacheAt = 0;
const CACHE_MS = 5 * 60 * 1000;

/**
 * Todos os grupos em que a sessao esta, em ordem alfabetica.
 *
 * Ordenado por nome porque a ordem que o WhatsApp devolve e por conversa mais
 * recente - com 100 grupos, procurar "NAZO GYN" numa lista que muda de ordem a
 * cada abertura e pior do que util. A busca do painel faz o resto.
 */
async function listarGrupos({ force = false } = {}) {
  if (!force && cache && Date.now() - cacheAt < CACHE_MS) return cache;

  const chats = await listChats();
  cache = chats
    .filter((c) => c.id.endsWith('@g.us'))
    .map((c) => ({ id: c.id, label: c.name || c.id }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  cacheAt = Date.now();
  return cache;
}

/**
 * Manda o texto nos grupos marcados, um por vez.
 *
 * Aqui a selecao e OBRIGATORIA - nos outros botoes, "sem selecao" significa a
 * lista inteira, que e um padrao seguro porque a lista e curta e conhecida.
 * Neste, a lista inteira sao todos os grupos da empresa: um pedido sem selecao
 * seria um disparo geral acidental.
 */
async function enviarParaGrupos(texto, idsSelecionados) {
  if (idsSelecionados === null || idsSelecionados === undefined) {
    const err = new Error('Marque os grupos que vao receber a mensagem.');
    err.codigo = 'selecao';
    throw err;
  }

  const grupos = selecionarGrupos(await listarGrupos(), idsSelecionados, 'destinos');

  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - a mensagem nao seria entregue. Reconecte a sessao primeiro.');
  }

  const resultado = { total: grupos.length, enviados: [], falhas: [] };

  for (let i = 0; i < grupos.length; i += 1) {
    const grupo = grupos[i];

    try {
      await sendText(grupo.id, texto);
      resultado.enviados.push(grupo.label);
      console.log(`[envio:ok] ${grupo.label}`);
    } catch (err) {
      const erro = err.response?.data ?? err.message;
      console.error(`[envio:falha] ${grupo.label}`, erro);
      resultado.falhas.push({
        label: grupo.label,
        erro: typeof erro === 'string' ? erro : JSON.stringify(erro),
      });
    }

    if (i < grupos.length - 1) await sleep(DELAY_MIN_MS + Math.random() * (DELAY_MAX_MS - DELAY_MIN_MS));
  }

  return resultado;
}

module.exports = { listarGrupos, enviarParaGrupos, DELAY_MIN_MS, DELAY_MAX_MS };
