const express = require('express');
const ticketService = require('../services/ticketService');
const messageService = require('../services/messageService');
const reactionService = require('../services/reactionService');
const contactService = require('../services/contactService');
const waha = require('../waha/client');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { emitirParaAgentes, emitirParaTicket } = require('../realtime/io');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const {
      status = null,
      assigned = null,
      tipo = 'todos',
      arquivadas = 'nao',
      historico = 'false',
      naoLidas = 'false',
    } = req.query;
    if (!['sim', 'nao', 'todas'].includes(arquivadas)) {
      return res.status(400).json({ error: 'arquivadas invalido' });
    }
    if (status && !['PENDING', 'IN_PROGRESS', 'CLOSED'].includes(status)) {
      return res.status(400).json({ error: 'status invalido' });
    }
    if (!['privado', 'grupo', 'todos'].includes(tipo)) {
      return res.status(400).json({ error: 'tipo invalido' });
    }
    const tickets = await ticketService.listar({
      status,
      assigned,
      tipo,
      arquivadas,
      incluirFechadas: historico === 'true',
      naoLidas: naoLidas === 'true',
      // Cortado em 120 caracteres: a caixa de procura manda o que a pessoa
      // escreve, e nao ha termo util maior que isso.
      busca: String(req.query.q ?? '').slice(0, 120),
      userId: req.user.id,
      limite: Math.min(Number(req.query.limit) || 100, 300),
    });
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

router.get('/counters', async (req, res, next) => {
  try {
    res.json({ counters: await ticketService.contadores(req.user.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * Numero digitado pelo atendente -> digitos completos, ou null se nao da pra
 * fazer nada com o que veio.
 *
 * Sem DDI assume 55: ninguem escreve "5562..." no dia a dia, escreve
 * "(62) 99999-9999" - e o WhatsApp nao resolve endereco nenhum sem o DDI.
 * A regra esta aqui, e nao so no painel, porque o servidor e que responde
 * por este contrato.
 */
function numeroCompleto(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  // 10 ou 11 = DDD + numero (fixo ou movel), ainda sem pais.
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d.length >= 12 ? d : null;
}

/**
 * Abre a conversa de um numero para FALAR PRIMEIRO. Sem isto o painel so
 * sabia responder a quem ja tinha escrito.
 *
 * Aceita um contacto ja gravado (`contactId`) ou um numero digitado. No
 * segundo caso quem resolve o endereco real e o WAHA - e e tambem ele que
 * diz se o numero tem WhatsApp, antes de criarmos contacto nenhum.
 *
 * Se a conversa ja existe, devolve a mesma: e o indice parcial de um ticket
 * aberto por contacto que garante isso, nao um `if` daqui.
 */
router.post('/start', async (req, res, next) => {
  try {
    const { contactId = null, phone = null } = req.body ?? {};

    let contacto = contactId ? await contactService.buscarPorId(contactId) : null;
    if (contactId && !contacto) {
      return res.status(404).json({ error: 'contato nao encontrado' });
    }

    if (!contacto) {
      const digitos = numeroCompleto(phone);
      if (!digitos) return res.status(400).json({ error: 'informe o número com DDD' });

      let chatId;
      try {
        chatId = await waha.resolveChatId(digitos);
      } catch (err) {
        // "nao tem WhatsApp" e resposta legitima, nao falha do servidor.
        return res.status(422).json({ error: err.message });
      }
      contacto = await contactService.upsert({ phone: digitos, chatId, nome: null });
    }

    const ticket = await ticketService.abrirPara(contacto.id);
    // Quem abre a conversa fica com ela - foi quem decidiu falar.
    await ticketService.assumir(ticket.id, req.user.id);

    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.status(201).json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    res.json({ ticket });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/messages', async (req, res, next) => {
  try {
    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });

    // `before` = o created_at da mensagem mais antiga que o painel ja tem.
    // E assim que se sobe no historico sem recarregar a conversa inteira.
    const antes = req.query.before ? new Date(String(req.query.before)) : null;
    if (antes && Number.isNaN(antes.getTime())) {
      return res.status(400).json({ error: 'before invalido' });
    }

    const messages = await messageService.listarDoTicket(req.params.id, {
      limite: Math.min(Number(req.query.limit) || 200, 500),
      antesDe: antes,
    });
    res.json({ ticket, messages });
  } catch (err) {
    next(err);
  }
});

/**
 * Quem ja falou nesta conversa, pelo historico todo - e nao so pelo pedaco
 * que o painel tem aberto. E daqui que sai a lista do "@" e o nome que
 * substitui o numero nas mencoes recebidas.
 */
router.get('/:id/participants', async (req, res, next) => {
  try {
    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    res.json({ participants: await messageService.participantesDoTicket(ticket.id) });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/assign', async (req, res, next) => {
  try {
    const alvo = req.body?.userId ?? req.user.id;
    // Transferir pra outra pessoa e sempre permitido; "roubar" uma conversa em
    // andamento so com forcar=true, que a UI pede confirmacao antes de mandar.
    const ticket = await ticketService.assumir(req.params.id, alvo, {
      forcar: req.body?.forcar === true || alvo !== req.user.id,
    });
    if (!ticket) {
      // Recusado por ter dono, nao por nao existir: dizer QUEM esta com a
      // conversa e o que permite ao painel perguntar "assumir mesmo assim?"
      // em vez de so informar que nao deu.
      const atual = await ticketService.buscarPorId(req.params.id);
      if (!atual) return res.status(404).json({ error: 'ticket nao encontrado' });
      return res.status(409).json({
        error:
          atual.status === 'CLOSED'
            ? 'esta conversa foi encerrada - reabra antes de assumir'
            : `esta conversa está com ${atual.assigned_user_name ?? 'outro atendente'}`,
        ticket: atual,
      });
    }

    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/close', async (req, res, next) => {
  try {
    const ticket = await ticketService.fechar(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });

    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/**
 * Reagir a uma mensagem. Emoji vazio retira a reacao.
 *
 * Grava primeiro e so depois manda ao WhatsApp - se o WAHA recusar, desfaz.
 * O contrario (mandar e so entao gravar) deixaria o cliente a ver um emoji
 * que o painel nao conhece.
 */
router.post('/:id/messages/:messageId/reaction', async (req, res, next) => {
  try {
    const emoji = String(req.body?.emoji ?? '');

    const mensagem = await messageService.porId(req.params.messageId);
    if (!mensagem || mensagem.ticket_id !== req.params.id) {
      return res.status(404).json({ error: 'mensagem nao encontrada nesta conversa' });
    }
    if (!mensagem.waha_message_id) {
      return res.status(409).json({ error: 'esta mensagem nao existe no WhatsApp' });
    }

    await reactionService.definir({
      messageId: mensagem.id,
      authorId: req.user.id,
      authorName: req.user.name,
      emoji,
      fromMe: true,
    });

    try {
      await waha.sendReaction(mensagem.waha_message_id, emoji);
    } catch (err) {
      // Desfaz para o painel nao mostrar o que o WhatsApp nao recebeu.
      await reactionService.definir({
        messageId: mensagem.id,
        authorId: req.user.id,
        emoji: '',
        fromMe: true,
      });
      console.error('[reacao:falhou]', err.response?.data ?? err.message);
      return res.status(502).json({ error: 'o WhatsApp recusou a reação' });
    }

    const reactions = await messageService.reacoesDe(mensagem.id);
    emitirParaTicket(req.params.id, 'message:reactions', {
      messageId: mensagem.id,
      ticket_id: req.params.id,
      reactions,
    });
    res.json({ reactions });
  } catch (err) {
    next(err);
  }
});

/** Arquivar / desarquivar, como no WhatsApp. Nao encerra o atendimento. */
router.post('/:id/archive', async (req, res, next) => {
  try {
    const ticket = await ticketService.arquivar(req.params.id, req.body?.arquivar !== false);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/** Silenciar: continua na lista, mas para de notificar. */
router.post('/:id/mute', async (req, res, next) => {
  try {
    const ticket = await ticketService.silenciar(req.params.id, req.body?.silenciar !== false);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/** Fixar no topo da lista, como no WhatsApp. */
router.post('/:id/pin', async (req, res, next) => {
  try {
    const ticket = await ticketService.fixar(req.params.id, req.body?.fixar !== false);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/** Marcar como nao lida, para a conversa voltar a chamar atencao. */
router.post('/:id/unread', async (req, res, next) => {
  try {
    const ticket = await ticketService.marcarNaoLido(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/** Reabre uma conversa encerrada - o historico inteiro continua la. */
router.post('/:id/reopen', async (req, res, next) => {
  try {
    const ticket = await ticketService.reabrir(req.params.id);
    if (!ticket) return res.status(409).json({ error: 'este ticket nao esta encerrado' });
    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/**
 * Nota interna: fica no historico da conversa e NUNCA vai para o WhatsApp.
 * Rota separada do envio de propósito - misturar as duas num so sitio é
 * como mandar para o cliente o que era recado para a equipa.
 */
router.post('/:id/notes', async (req, res, next) => {
  try {
    const texto = String(req.body?.content ?? '').trim();
    if (!texto) return res.status(400).json({ error: 'nota vazia' });

    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });

    const nota = await messageService.registarNota({
      ticketId: ticket.id,
      userId: req.user.id,
      texto,
    });
    emitirParaTicket(ticket.id, 'message:new', nota);
    res.status(201).json({ message: nota });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/read', async (req, res, next) => {
  try {
    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });

    await ticketService.marcarLido(req.params.id);
    // Espelha o "lido" no WhatsApp do cliente. Falhar aqui nao e motivo pra
    // devolver erro - o contador do painel ja foi zerado.
    if (ticket.wa_chat_id) await waha.sendSeen(ticket.wa_chat_id).catch(() => {});

    const completo = await ticketService.buscarPorId(req.params.id);
    emitirParaAgentes('ticket:updated', completo);
    res.json({ ticket: completo });
  } catch (err) {
    next(err);
  }
});

/**
 * Envio do atendente. A mensagem e gravada como PENDING antes de ir pro WAHA e
 * so vira SENT depois do aceite - ver messageService.registarSaida.
 */
router.post('/:id/messages', async (req, res, next) => {
  try {
    const {
      content = '',
      mediaPath = null,
      mediaMimetype = null,
      filename = null,
      replyTo = null,
      mentions = [],
    } = req.body ?? {};
    const texto = String(content).trim();

    if (!texto && !mediaPath) {
      return res.status(400).json({ error: 'mensagem vazia' });
    }
    // Enderecos do WhatsApp, nada mais - esta lista vai direta para o WAHA.
    const mencoes = (Array.isArray(mentions) ? mentions : [])
      .filter((m) => typeof m === 'string' && /^\d{5,20}@(c\.us|lid)$/.test(m))
      .slice(0, 50);
    // So caminhos que nos proprios geramos - nao e um proxy aberto.
    if (mediaPath && !/^\/media\/[\w.-]+$/.test(mediaPath)) {
      return res.status(400).json({ error: 'caminho de midia invalido' });
    }

    const ticket = await ticketService.buscarPorId(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'ticket nao encontrado' });
    if (ticket.status === 'CLOSED') {
      return res.status(409).json({ error: 'ticket fechado - reabra antes de responder' });
    }

    // Responder e assumir: ninguem responde uma conversa "da fila" sem ficar
    // com ela, e exigir dois cliques so gera conversa com dois donos.
    if (!ticket.assigned_user_id) {
      await ticketService.assumir(ticket.id, req.user.id);
    }

    const chatId = ticket.wa_chat_id ?? (await waha.resolveChatId(ticket.phone_number));
    if (!ticket.wa_chat_id) {
      // `ehGrupo` tem de ir: o upsert grava sempre o valor recebido, e sem ele
      // um grupo passaria a contar como conversa privada e sumia da aba.
      await contactService.upsert({
        phone: ticket.phone_number,
        chatId,
        nome: null,
        ehGrupo: ticket.is_group,
      });
    }

    const { mensagem } = await messageService.registarSaida({
      ticketId: ticket.id,
      userId: req.user.id,
      texto,
      // Guarda o caminho relativo; o absoluto so existe para o WAHA, abaixo.
      media: mediaPath ? { url: mediaPath, mimetype: mediaMimetype } : null,
      replyTo,
    });

    /**
     * O que sai para o WhatsApp leva o nome de quem respondeu; o que fica
     * gravado e so o texto. Assim o cliente sabe com quem fala, e o painel
     * nao repete o nome (ja o mostra na bolha).
     */
    const textoParaEnviar =
      config.assinarMensagens && texto ? `*${req.user.name}*\n${texto}` : texto;

    // Mostra na conversa de imediato, com o estado PENDING - a UI desenha o
    // relogio ate chegar a confirmacao.
    emitirParaTicket(ticket.id, 'message:new', mensagem);

    let wahaMessageId = null;
    try {
      wahaMessageId = mediaPath
        ? await waha.sendFile(chatId, {
            // O WAHA busca o ficheiro de dentro do Docker - precisa do
            // endereco absoluto que so vale para ele.
            url: `${config.mediaBaseUrl.replace(/\/media\/?$/, '')}${mediaPath}`,
            mimetype: mediaMimetype,
            filename,
            caption: textoParaEnviar || undefined,
            replyTo,
          })
        : await waha.sendText(chatId, textoParaEnviar, { replyTo, mentions: mencoes });
    } catch (err) {
      const falhou = await messageService.marcarFalha(mensagem.id);
      emitirParaTicket(ticket.id, 'message:updated', falhou);
      console.error('[envio:falhou]', err.response?.data ?? err.message);

      // Este erro vem do motor WEBJS do WAHA e so acontece com anexo - texto
      // passa na mesma conversa. Dizer isso ao atendente poupa-lhe tentar
      // cinco vezes a achar que a culpa e do ficheiro dele.
      const detalhe = JSON.stringify(err.response?.data ?? '');
      const bugDoWaha = mediaPath && detalhe.includes('must include an id property');

      return res.status(502).json({
        error: bugDoWaha
          ? 'O WhatsApp recusou o anexo (limitação do WAHA nesta versão). O texto funciona normalmente.'
          : 'o WhatsApp recusou o envio',
        message: falhou,
      });
    }

    const { mensagem: confirmada, duplicadaId } = await messageService.confirmarEnvio(
      mensagem.id,
      wahaMessageId
    );
    // O eco do webhook correu a nossa frente e gravou esta mesma resposta como
    // linha nova; foi apagada, e quem estiver a ver a conversa tira-a da tela.
    if (duplicadaId) {
      emitirParaTicket(ticket.id, 'message:deleted', { id: duplicadaId, ticket_id: ticket.id });
    }
    emitirParaTicket(ticket.id, 'message:updated', confirmada);

    const completo = await ticketService.buscarPorId(ticket.id);
    emitirParaAgentes('ticket:updated', completo);

    res.status(201).json({ message: confirmada });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
