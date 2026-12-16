const fs = require('fs');
const path = require('path');
const config = require('../config');
const { parseOS } = require('../os/parseOS');
const eventoService = require('./eventoService');

/**
 * Transforma a Ordem de Servico que chegou num grupo num evento da agenda.
 *
 * NAO filtra por grupo de proposito. A tentacao e dizer "so os grupos com
 * EVENTOS no nome", mas na pratica a OS-2026-0075 foi parar no grupo de
 * SUPORTE E TI - e esse evento teria desaparecido. Quem decide e o
 * DOCUMENTO: se tem numero de OS e os campos basicos, e um evento, venha de
 * onde vier.
 */

/** Barato, antes de abrir o ficheiro: so PDF, e so com cara de OS. */
function pareceOS(mensagem) {
  if (mensagem.media_mimetype !== 'application/pdf') return false;
  if (!mensagem.media_url) return false;
  // O nome do anexo vai no `content` ("OS-2026-0095_ATIVA.pdf").
  return /OS-\d{4}-\d{4}/i.test(mensagem.content ?? '');
}

/** O caminho gravado e relativo ("/media/xxx.pdf"); o ficheiro esta no disco. */
function caminhoLocal(mediaUrl) {
  if (typeof mediaUrl !== 'string' || !mediaUrl.startsWith('/media/')) return null;
  return path.join(config.mediaDir, path.basename(mediaUrl));
}

/**
 * Devolve `{ evento, novo }` quando virou evento, ou null quando o anexo nao
 * era uma OS. Nunca lanca: um PDF estranho no grupo nao pode derrubar o
 * processamento da mensagem.
 */
async function processarMensagem(mensagem, { ticketId = null, enviadoPor = null } = {}) {
  if (!pareceOS(mensagem)) return null;

  const caminho = caminhoLocal(mensagem.media_url);
  if (!caminho || !fs.existsSync(caminho)) return null;

  try {
    const dados = await parseOS(fs.readFileSync(caminho));
    if (!dados) return null;

    const { evento, novo } = await eventoService.registar(dados, {
      mediaUrl: mensagem.media_url,
      ticketId,
      enviadoPor,
    });

    console.log(
      `[evento:${novo ? 'novo' : 'atualizado'}] ${evento.numero_os} ` +
        `${evento.data_evento.toISOString?.().slice(0, 10) ?? evento.data_evento} ` +
        `${evento.unidade} (${evento.convidados} convidados)`
    );
    return { evento, novo };
  } catch (err) {
    console.error('[evento:falhou]', mensagem.content, err.message);
    return null;
  }
}

module.exports = { processarMensagem, pareceOS };
