const crypto = require('crypto');
const express = require('express');
const config = require('../config');
const { parseMensagem, parseAck, parseReacao } = require('../waha/parseWebhook');
const { isTargetMentioned } = require('../waha/mentions');
const reactionService = require('../services/reactionService');
const messageService = require('../services/messageService');
const ticketService = require('../services/ticketService');
const grupoService = require('../services/grupoService');
const mediaService = require('../services/mediaService');
const osIngestService = require('../services/osIngestService');
const { emitirParaAgentes, emitirParaTicket } = require('../realtime/io');

const router = express.Router();

/**
 * O webhook e a unica rota sem JWT - quem chama e o WAHA, nao uma pessoa. A
 * prova de identidade e o segredo partilhado no header, comparado em tempo
 * constante pra nao vazar o valor byte a byte pelo tempo de resposta.
 */
function segredoConfere(recebido) {
  if (typeof recebido !== 'string') return false;
  const a = crypto.createHash('sha256').update(recebido).digest();
  const b = crypto.createHash('sha256').update(config.webhookSecret).digest();
  return crypto.timingSafeEqual(a, b);
}

router.post('/waha', async (req, res) => {
  if (!segredoConfere(req.header('X-Webhook-Secret'))) {
    return res.status(401).json({ error: 'segredo invalido' });
  }

  // Responde JA. O WAHA reenvia o evento se demorarmos, e processar primeiro
  // transformaria uma gravacao lenta numa enxurrada de duplicados.
  res.json({ ok: true });

  try {
    await processar(req.body);
  } catch (err) {
    console.error('[webhook:erro]', err.message);
  }
});

async function processar(body) {
  const evento = body?.event;

  if (evento === 'message.ack') {
    const ack = parseAck(body);
    if (!ack) return;

    const atualizada = await messageService.aplicarAck(ack.wahaMessageId, ack.status);
    // Null = ACK fora de ordem (ja estava num estado mais avancado) ou
    // mensagem que nao e nossa. Nos dois casos nao ha o que avisar.
    if (atualizada) emitirParaTicket(atualizada.ticket_id, 'message:updated', atualizada);
    return;
  }

  if (evento === 'message.reaction') {
    const r = parseReacao(body);
    if (!r?.alvoWahaId) return;

    // Eco da nossa propria reacao: quando o atendente clica, gravamos na hora
    // e so depois mandamos ao WhatsApp - que nos devolve o evento. Sem este
    // filtro a mesma reacao contava duas vezes ("Administrador, alguem").
    if (r.fromMe) return;

    // A reacao pode ser a uma mensagem anterior ao nosso historico - nesse
    // caso nao ha onde a pendurar, e ignora-se.
    const alvo = await reactionService.porWahaId(r.alvoWahaId);
    if (!alvo) return;

    await reactionService.definir({
      messageId: alvo.id,
      authorId: r.autorId ?? 'desconhecido',
      authorName: r.autorNome,
      emoji: r.emoji,
      fromMe: r.fromMe,
    });

    const reacoes = await messageService.reacoesDe(alvo.id);
    emitirParaTicket(alvo.ticket_id, 'message:reactions', {
      messageId: alvo.id,
      ticket_id: alvo.ticket_id,
      reactions: reacoes,
    });
    return;
  }

  if (evento !== 'message' && evento !== 'message.any') return;

  const msg = parseMensagem(body);
  // null = evento sem conteudo (reacao, evento de sistema).
  if (!msg) return;

  // Copia o anexo para o nosso disco ANTES de gravar - ver mediaService.
  if (msg.media) msg.media = await mediaService.trazerParaCa(msg.media);

  if (msg.fromMe) return processarSaida(msg);

  // So importa em grupo: 1:1 nao tem "@mencao", e sem MENTION_TARGETS
  // configurado o recurso fica desligado (ver waha/mentions.js).
  const mencionado = msg.ehGrupo && isTargetMentioned(msg.mentionedIds, config.mentionTargets);

  const resultado = await messageService.registarEntrada({ ...msg, mencionado });
  // null = reenvio do mesmo evento pelo WAHA.
  if (!resultado) return;

  // Grupo recem-visto nao tem nome: o webhook nao o traz. Dispara a busca em
  // segundo plano - nunca aqui dentro, que esta rota tem de responder rapido.
  if (msg.ehGrupo && !resultado.contacto.name) {
    grupoService.sincronizarEmSegundoPlano();
  }

  const ticket = await ticketService.buscarPorId(resultado.ticket.id);

  emitirParaTicket(ticket.id, 'message:new', resultado.mensagem);
  emitirParaAgentes('ticket:updated', ticket);

  // Ordem de Servico anexada vira evento na agenda. Depois de avisar a
  // conversa, nunca antes: ler o PDF leva tempo e a mensagem tem de aparecer
  // na hora para quem esta a atender.
  const criado = await osIngestService.processarMensagem(resultado.mensagem, {
    ticketId: ticket.id,
    enviadoPor: msg.autorNome ?? ticket.contact_name ?? null,
  });
  if (criado) emitirParaAgentes('event:upserted', criado.evento);
  // Evento proprio pra notificacao do sistema: a extensao so avisa o atendente
  // quando a mensagem e do cliente, nunca em eco das suas proprias.
  // Conversa silenciada continua a atualizar a lista, mas nao avisa ninguem.
  //
  // `mentioned` vai junto porque e a extensao (App.jsx > notificar) que decide
  // SE avisa: em grupo, so quando isto e true - senao seriam centenas de
  // avisos por dia e o alerta deixaria de significar alguma coisa.
  if (!ticket.muted) {
    emitirParaAgentes('inbox:new_message', {
      ticket,
      message: { ...resultado.mensagem, mentioned: mencionado },
    });
  }
}

/**
 * Mensagem que saiu do NOSSO numero: alguem respondeu pelo telemovel ou pelo
 * WhatsApp Web, fora do Hub. Sem isto o painel mostrava meia conversa - as
 * perguntas do cliente e nenhuma das respostas dadas por fora.
 *
 * O mesmo evento traz tambem o eco do que o proprio Hub acabou de enviar;
 * quem separa as duas coisas e registarSaidaDoTelemovel, que adota o eco em
 * vez de duplicar a bolha.
 *
 * Depende do evento `message.any` estar ligado no webhook da sessao: o evento
 * `message` sozinho so entrega o que CHEGA. Ver README > "Ligar o webhook".
 */
async function processarSaida(msg) {
  const resultado = await messageService.registarSaidaDoTelemovel(msg);
  // null = reenvio do mesmo evento pelo WAHA.
  if (!resultado) return;

  if (msg.ehGrupo && !resultado.contacto.name) {
    grupoService.sincronizarEmSegundoPlano();
  }

  // Eco do nosso proprio envio: a bolha ja esta na tela, so ganhou o id do
  // WhatsApp. Mandar "message:new" aqui duplicaria o que o atendente escreveu.
  emitirParaTicket(
    resultado.ticket.id,
    resultado.adotada ? 'message:updated' : 'message:new',
    resultado.mensagem
  );

  const ticket = await ticketService.buscarPorId(resultado.ticket.id);
  emitirParaAgentes('ticket:updated', ticket);
  // Nenhuma notificacao: a mensagem e nossa, quem a mandou ja sabe dela.
}

module.exports = router;
