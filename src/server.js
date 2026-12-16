const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const config = require('./config');
const { extractWahaMessage } = require('./waha/extractPayload');
const { isTargetMentioned } = require('./waha/mentions');
const { classifyMessage } = require('./classifier/classifyMessage');
const { interpretMessage } = require('./classifier/interpretMessage');
const { checkGroqModel } = require('./ai/groqJson');
const { buildTicketPayload } = require('./pipeline/buildTicketPayload');
const { createTicket } = require('./ticketing/ticketService');
const { createPause } = require('./ticketing/salesPauseService');
const { sendText, getMe, getMyLid, surfaceChat } = require('./waha/wahaClient');
const { startWatchdog, stopWatchdog } = require('./waha/sessionWatchdog');
const { mentionTag } = require('./waha/mentionTag');
const { getStoresForGroup } = require('./config/storeMapping');
const { parseChannels } = require('./pipeline/parseChannels');
const { cleanItemName } = require('./pipeline/cleanItemName');
const { tituloDoChamado, buildChamadoMessage } = require('./pipeline/chamadoAgrupado');
const { pausarAutomaticamente, despausarAutomaticamente } = require('./eped/integracao');
const systemState = require('./store/systemState');
const callLog = require('./store/callLog');
const processedMessages = require('./store/processedMessages');
const apiRouter = require('./routes/api');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// A pausa feita pela automacao vale so pro Tablet. Vai explicito na confirmacao
// do grupo pra ninguem achar que iFood/99 tambem foram pausados - antes a
// mensagem listava os canais PEDIDOS, o que dava a entender que todos tinham
// sido atendidos.
const PAUSA_CANAL_AVISO = '⚠️ As pausas foram feitas apenas no canal Tablet.';

// Derruba o boot se faltar algum segredo obrigatorio, antes de abrir a porta.
config.validateConfig();

const app = express();

// Atras de proxy reverso (nginx/Cloudflare) sem isso o req.ip vira sempre o IP
// do proxy - o que juntaria todo mundo no mesmo balde do rate limit de login.
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));
app.use('/api', apiRouter);

function isAuthorized(req) {
  const provided = req.header('X-Webhook-Secret');
  if (typeof provided !== 'string') return false;

  const expected = config.waha.webhookSecret;
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

app.post('/webhooks/waha', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  // Responde imediatamente ao WAHA para nao gerar timeout/retry no lado dele.
  res.status(200).json({ received: true });

  let extracted;
  try {
    extracted = extractWahaMessage(req.body);
  } catch (err) {
    console.error('[waha:extract-erro]', err.message);
    return;
  }
  if (!extracted) return; // evento nao e uma mensagem valida (ex.: fromMe, ack, etc.)

  // WAHA pode reenviar o mesmo evento de webhook (retry) - sem essa checagem
  // o mesmo chamado seria aberto e a mesma confirmacao mandada 2x no grupo.
  if (extracted.messageId && processedMessages.isDuplicate(extracted.messageId)) {
    console.warn('[waha:duplicado-ignorado]', extracted.messageId);
    return;
  }

  const me = await getMe().catch((err) => {
    console.error('[waha:getMe-erro]', err.message);
    return null;
  });
  // O LID e o alvo que realmente importa: mencao em grupo SEMPRE chega como
  // "<lid>@lid", nunca como telefone. Ele vem em `me.lid` nas versoes antigas do
  // WAHA e, quando nao vem (2026.8.1 em diante), e resolvido pelo telefone.
  const myLid = await getMyLid().catch((err) => {
    console.error('[waha:lid-erro]', err.message);
    return null;
  });
  const mentionTargets = [config.trigger.mentionNumber, me?.id, me?.lid, myLid].filter(Boolean);
  const mentioned = isTargetMentioned(extracted.mentionedIds, mentionTargets);
  const baseEntry = {
    waId: extracted.waId,
    phone: extracted.phone,
    requesterName: extracted.requesterName,
    rawText: extracted.rawText,
    mentioned,
  };

  const ehGrupoDeLoja = getStoresForGroup(extracted.waId).length > 0;

  // QUALQUER mensagem num grupo de loja desarquiva a conversa e deixa ela nao
  // lida - nao so as que mencionam o bot. Motivo: pedido urgente chega sem
  // mencao direto ("Ajusta a sobreposicao no KDS 3 e KDS cozinha quente"), o bot
  // ignora, e com o grupo arquivado ninguem ve. Perder um desses tem custo real
  // pra quem responde pelo suporte.
  //
  // Vale a pena porque o volume e baixo: ~56 mensagens/dia divididas em 15
  // grupos. Fosse a conversa geral (os grupos nao mapeados, 173 de 200 eventos),
  // tudo ficaria sempre nao lido e o aviso nao significaria mais nada.
  //
  // Sem await: e so visibilidade, nao pode atrasar o processamento do pedido.
  if (ehGrupoDeLoja && config.behavior.surfaceChats) {
    surfaceChat(extracted.waId, { unread: true });
  }

  if (!systemState.isChamadosEnabled() && !systemState.isPausasEnabled()) {
    callLog.recordCall({ ...baseEntry, status: 'disabled', type: null });
    return; // chamados e pausas desativados no painel -> nem vale chamar a IA
  }

  if (!mentioned) {
    callLog.recordCall({ ...baseEntry, status: 'no_mention', type: null });
    return; // mensagem nao menciona o numero responsavel -> ignorar
  }

  if (!ehGrupoDeLoja) {
    callLog.recordCall({ ...baseEntry, status: 'no_store_mapping', type: null });
    return; // grupo fora dos "Suporte e TI" mapeados -> ignora completamente (nem chama a IA)
  }

  // Cada mensagem pode conter VARIOS pedidos ao mesmo tempo (ex.: "pausa X e Y,
  // despausa Z"). A IA retorna uma lista de acoes; se ela falhar, o regex de
  // fallback so cobre 1 acao por mensagem.
  let actions;

  try {
    actions = await interpretMessage(extracted.rawText);
  } catch (err) {
    console.error('[ia:erro]', err.response?.data ?? err.message);
    const fallback = classifyMessage(extracted.rawText); // IA fora do ar -> cai pro regex
    actions = fallback ? [{ type: fallback.type, description: fallback.description, channels: [] }] : [];
  }

  if (!actions || actions.length === 0) {
    // A conversa ja foi desarquivada/marcada como nao lida no topo do handler.
    callLog.recordCall({ ...baseEntry, status: 'no_match', type: null });
    return; // mensagem nao relacionada a SUPORTE/PAUSA/DESPAUSA -> ignorar
  }

  await processActions(extracted, actions, baseEntry);
});

/**
 * Acrescenta uma mencao (@numero clicavel) a quem pediu, pedindo pra
 * validar o resultado. Retorna texto e a lista de mentions pra passar
 * pro sendText.
 */
function withRequesterMention(extracted, text, anyOk = true) {
  const tag = mentionTag(extracted.requesterId);
  if (!tag) return { text, mentions: [] };
  // Se nada deu certo (erro no registro / grupo sem loja mapeada), nao faz
  // sentido pedir pra "validar" algo que a gente nao conseguiu fazer.
  const closing = anyOk ? `${tag} pode validar? 🙏` : `${tag}, da uma olhada ai pra gente tentar de novo? 🙏`;
  return { text: `${text}\n\n${closing}`, mentions: [extracted.requesterId] };
}

/**
 * Envia a confirmacao com atraso (config.behavior.pauseReplyDelayMs) para dar
 * tempo do operador pausar/despausar manualmente nos apps (iFood/99Food/Tablet)
 * antes do bot "confirmar" no grupo. O registro no sistema ja aconteceu na
 * hora - so a mensagem de resposta e adiada.
 */
function scheduleReply(chatId, text, mentions = []) {
  setTimeout(() => {
    sendText(chatId, text, mentions)
      // Depois de responder, sobe a conversa e deixa nao lida. Responder marca a
      // conversa como LIDA no lado do bot, entao sem isso ela afundava de novo -
      // e a mencao ao solicitante nem sempre aparece como notificacao.
      .then(() => (config.behavior.surfaceChats ? surfaceChat(chatId, { unread: true }) : null))
      .catch((err) => console.error('[waha:erro-ao-responder]', err.message));
  }, config.behavior.pauseReplyDelayMs);
}

async function createTicketRecord(extracted, classification, clientId) {
  const ticketPayload = buildTicketPayload(extracted, classification, clientId);
  console.log('[ticket:intermediario]', JSON.stringify(ticketPayload, null, 2));
  return createTicket(ticketPayload);
}

/**
 * Cria o chamado de auditoria para uma pausa/despausa sem derrubar o fluxo
 * principal caso falhe - a pausa em si ja foi registrada e e o que importa
 * operacionalmente, o chamado aqui e so o registro/rastreio no sistema de TI.
 */
async function createTicketSafely(extracted, classification, clientId) {
  try {
    const result = await createTicketRecord(extracted, classification, clientId);
    return result.ticketNumber ? `#${result.ticketNumber}` : null;
  } catch (err) {
    console.error('[pausa:chamado-erro]', err.response?.data ?? err.message);
    return null;
  }
}

/**
 * Monta a confirmacao listando item por item o que foi pedido. Antes a resposta
 * era so "Pausa realizada com sucesso", e o grupo nao tinha como saber se o bot
 * entendeu certo o pedido - repetir a lista de volta e o que da confianca de
 * que a coisa certa foi registrada (e deixa o erro obvio quando acontece).
 *
 * Continua sendo UMA mensagem so, mesmo com varios itens.
 */
function formatConfirmation({ emoji, titulo, items, rodape }) {
  const linhas = [`${emoji} ${titulo}`, ''];
  linhas.push(...items.map((item) => `• ${item}`));

  if (rodape) {
    linhas.push('', rodape);
  }

  return linhas.join('\n');
}

/**
 * Linha extra pra confirmacao do WhatsApp sobre a tentativa automatica no
 * ePed - hoje so a Nazo Asa Sul tem isso configurado (ver eped/integracao.js
 * e config/index.js > eped.porLoja), entao pra qualquer outra loja
 * `resultadosPorLoja` vem vazio e esta funcao devolve null - a mensagem fica
 * identica a de antes da integracao existir.
 *
 * Marcado "🧪 (teste)" de proposito: e uma automacao nova, ainda sendo
 * validada - nao deve ser lida como substituta da acao manual (ver
 * PAUSA_CANAL_AVISO), so como um "a gente ja tentou, confirma do mesmo jeito".
 */
function linhaEped(resultadosPorLoja, verboInfinitivo, participio) {
  if (resultadosPorLoja.length === 0) return null;

  if (resultadosPorLoja.every((r) => r.encontrados === 0)) {
    return `🧪 ePed: não achei esse item no catálogo pra ${verboInfinitivo} automaticamente - segue manual.`;
  }

  const todos = resultadosPorLoja.flatMap((r) => r.resultados);
  const falhas = todos.filter((r) => !r.ok);

  if (falhas.length === todos.length) {
    return `🧪 ePed: tentei ${verboInfinitivo} automaticamente e falhou (${falhas.length} código(s)) - segue manual.`;
  }
  if (falhas.length > 0) {
    return (
      `🧪 ePed: ${todos.length - falhas.length}/${todos.length} código(s) ${participio} automaticamente` +
      ` - ${falhas.length} falhou/falharam, confirme manual.`
    );
  }
  return `🧪 ePed: ${todos.length} código(s) ${participio} automaticamente no sistema (teste).`;
}

/**
 * Remove itens repetidos da mesma mensagem. A IA gera uma acao por item POR
 * CANAL, entao "Pausar no tablet: X, Y / Pausar no iFood: X" volta com X duas
 * vezes - e como as pausas sao agrupadas numa linha so (ver
 * processPausaAction), o item apareceria duplicado no registro.
 */
function dedupeItems(descriptions) {
  const seen = new Map();
  for (const description of descriptions) {
    const key = description.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, description);
  }
  return [...seen.values()];
}

/**
 * Processa TODAS as acoes extraidas de uma mensagem (pode ser 1 ou varias).
 * Chamados de SUPORTE respondem NA HORA, uma unica mensagem consolidada por
 * acao de SUPORTE (mesmo se abrir 2 chamados num grupo CP/NZ - ver
 * processSuporteAction). Pausa/despausa mandam UMA UNICA resposta
 * consolidada, sempre depois do atraso configurado em
 * config.behavior.pauseReplyDelayMs (da tempo do operador pausar/despausar
 * manualmente nos apps antes do bot "confirmar").
 *
 * Chamados e Pausas/Despausas sao ligados/desligados de forma independente
 * no painel - uma mensagem com os dois tipos misturados processa so o(s)
 * tipo(s) ativado(s) e ignora o resto (fica registrado como "disabled").
 */
async function processActions(extracted, actions, baseEntry) {
  const pausaDescriptions = [];
  const pausaChannels = new Set();
  const despausaDescriptions = [];
  const suporteDescriptions = [];

  for (const action of actions) {
    if (action.type === 'SUPORTE') {
      if (!systemState.isChamadosEnabled()) {
        callLog.recordCall({ ...baseEntry, status: 'disabled', type: action.type });
        continue;
      }
      suporteDescriptions.push(action.description);
      continue;
    }

    if (!systemState.isPausasEnabled()) {
      callLog.recordCall({ ...baseEntry, status: 'disabled', type: action.type });
      continue;
    }

    if (action.type === 'PAUSA_MATERIAL') {
      pausaDescriptions.push(action.description);
      (action.channels || []).forEach((ch) => pausaChannels.add(ch));
    } else {
      despausaDescriptions.push(action.description);
    }
  }

  // Tudo que a mesma mensagem pediu de SUPORTE vira UM chamado, nao um por
  // item. Uma lista de ajustes de cardapio chegou a virar 18 chamados (#5188 a
  // #5205) e 18 avisos no grupo - o time trata a lista como UM servico, entao
  // 18 chamados so multiplicam triagem e fechamento.
  if (suporteDescriptions.length > 0) {
    await processSuporteAction(extracted, dedupeItems(suporteDescriptions), baseEntry);
  }

  // Todos os itens de PAUSA/DESPAUSA pedidos na mesma mensagem viram UMA
  // unica mensagem de confirmacao (nao 1 por item) - time pediu pra ficar
  // mais organizado no grupo.
  const replyLines = [];
  if (pausaDescriptions.length > 0) {
    replyLines.push(await processPausaAction(extracted, dedupeItems(pausaDescriptions), baseEntry, [...pausaChannels]));
  }
  if (despausaDescriptions.length > 0) {
    replyLines.push(await processDespausaAction(extracted, dedupeItems(despausaDescriptions), baseEntry));
  }

  if (replyLines.length === 0) return; // nada de pausa/despausa processado -> sem confirmacao no whatsapp

  const anyOk = replyLines.some((line) => line.ok);
  const combinedText = replyLines.map((line) => line.text).join('\n\n');
  const { text, mentions } = withRequesterMention(extracted, combinedText, anyOk);
  scheduleReply(extracted.waId, text, mentions);
}

/**
 * Grupos "CP/NZ" atendem 2 lojas ao mesmo tempo -> o chamado de suporte e
 * replicado pra cada loja do grupo (na pratica, quase sempre 1 loja so), mas
 * isso e so um detalhe de backend - no WhatsApp sai UMA UNICA mensagem de
 * confirmacao, com os numeros de todos os chamados abertos. Se um store der
 * erro, so fica registrado no painel; se TODOS derem erro, nao manda
 * mensagem nenhuma no grupo.
 */
async function processSuporteAction(extracted, descricoes, baseEntry) {
  const classification = { type: 'SUPORTE', description: tituloDoChamado(descricoes) };
  const stores = getStoresForGroup(extracted.waId);
  const results = [];

  for (const store of stores) {
    try {
      const result = await createTicketRecord(extracted, classification, store.clientId);

      callLog.recordCall({
        ...baseEntry,
        status: 'processed',
        type: classification.type,
        reference: result.ticketNumber
          ? `#${result.ticketNumber}${stores.length > 1 ? ` (${store.name})` : ''}`
          : null,
      });

      results.push({ store, ticketNumber: result.ticketNumber });
    } catch (err) {
      const errorData = err.response?.data ?? err.message;
      console.error('[ticket:erro]', errorData);

      callLog.recordCall({
        ...baseEntry,
        status: 'error',
        type: classification.type,
        error: typeof errorData === 'string' ? errorData : JSON.stringify(errorData),
      });
    }
  }

  if (results.length === 0) return; // todos os stores falharam -> sem mensagem de erro no grupo

  const { text, mentions } = buildChamadoMessage({ descricoes, results, extracted });
  sendText(extracted.waId, text, mentions)
    .then(() => (config.behavior.surfaceChats ? surfaceChat(extracted.waId, { unread: true }) : null))
    .catch((err) => console.error('[waha:erro-ao-responder]', err.message));
}

/**
 * Junta TODOS os itens de PAUSA pedidos na mesma mensagem numa unica pausa -
 * 1 linha so na tabela sales_pauses, 1 chamado de auditoria, 1 mensagem de
 * confirmacao no grupo - em vez de repetir tudo por item. A confirmacao no
 * WhatsApp e so "Pausa realizada com sucesso" + mencao: o grupo ja sabe o que
 * pediu, nao precisa do bot repetindo item, loja e canais de volta.
 *
 * Decisao explicita do time: preferem ver a pausa "em lote" organizada, mesmo sabendo que isso
 * significa que so da pra despausar o lote inteiro depois, nao mais item por
 * item dentro dele (ver DESPAUSA_MATERIAL em processDespausaAction, que
 * continua buscando por item individualmente e por isso ainda funciona
 * tanto pra pausas antigas quanto pra esses lotes novos).
 */
async function processPausaAction(extracted, itemDescriptions, baseEntry, channelsHint) {
  const stores = getStoresForGroup(extracted.waId);
  const items = itemDescriptions.map(cleanItemName);
  const combinedItem = items.join(', ');

  if (stores.length === 0) {
    callLog.recordCall({ ...baseEntry, status: 'no_store_mapping', type: 'PAUSA_MATERIAL' });
    return {
      text: `⚠️ Pausa: ${combinedItem}\nEsse grupo ainda nao esta mapeado pra uma loja - fala com o time de TI.`,
      ok: false,
    };
  }

  const channels = channelsHint && channelsHint.length > 0 ? channelsHint : parseChannels(extracted.rawText);
  const classification = { type: 'PAUSA_MATERIAL', description: combinedItem };

  let okCount = 0;
  const epedResultados = [];
  for (const store of stores) {
    try {
      await createPause({
        item: combinedItem,
        store: store.name,
        requester: extracted.requesterName || extracted.phone,
        channels,
      });

      // Teste: so a Nazo Asa Sul tem integracao com o ePed configurada (ver
      // eped/integracao.js) - em qualquer outra loja isto devolve null e nao
      // faz chamada nenhuma.
      const epedResultado = await pausarAutomaticamente(store.clientId, items);
      if (epedResultado) epedResultados.push(epedResultado);

      const ticketRef = await createTicketSafely(extracted, classification, store.clientId);

      callLog.recordCall({
        ...baseEntry,
        status: 'processed',
        type: 'PAUSA_MATERIAL',
        reference: `Pausa: ${combinedItem} (${store.name})${ticketRef ? ` | Chamado ${ticketRef}` : ''}`,
      });

      okCount += 1;
    } catch (err) {
      const errorData = err.response?.data ?? err.message;
      console.error('[pausa:erro]', errorData);

      callLog.recordCall({
        ...baseEntry,
        status: 'error',
        type: 'PAUSA_MATERIAL',
        error: typeof errorData === 'string' ? errorData : JSON.stringify(errorData),
      });
    }
  }

  if (okCount === 0) {
    return { text: '⚠️ Nao consegui registrar a pausa automaticamente. Tente novamente em alguns minutos.', ok: false };
  }

  return {
    text: formatConfirmation({
      emoji: '⏸️',
      titulo: items.length > 1 ? 'Itens pausados com sucesso' : 'Item pausado com sucesso',
      items,
      // A pausa da automacao cobre SO o Tablet. Dizer isso na cara e o que
      // impede o grupo de assumir que iFood/99 tambem foram pausados e deixar
      // item vendendo sem estoque nos outros canais. A linha do ePed (quando
      // existe) vai ALEM desse aviso, nunca no lugar dele - ver linhaEped().
      rodape: [PAUSA_CANAL_AVISO, linhaEped(epedResultados, 'bloquear', 'bloqueado(s)')]
        .filter(Boolean)
        .join('\n'),
    }),
    ok: true,
  };
}

/**
 * Despausa NAO procura pausa ativa nenhuma. O sistema de verdade e o app
 * (iFood/99/Tablet), onde o operador ja despausou com a propria mao - a
 * automacao existe pra REGISTRAR o pedido, nao pra dar baixa em linha de
 * tabela. A versao anterior tentava casar o item com uma pausa ativa por
 * substring e, quando nao achava (nome diferente, pausa em lote, pausa feita
 * fora do bot), gravava um "erro" que nao era erro nenhum.
 *
 * Os itens vao AGRUPADOS num chamado por loja, igual a pausa - um chamado por
 * item por loja enchia a fila de coisa repetida pra fechar depois.
 */
async function processDespausaAction(extracted, itemDescriptions, baseEntry) {
  const stores = getStoresForGroup(extracted.waId);
  const items = itemDescriptions.map(cleanItemName);
  const combinedItem = items.join(', ');

  if (stores.length === 0) {
    callLog.recordCall({ ...baseEntry, status: 'no_store_mapping', type: 'DESPAUSA_MATERIAL' });
    return {
      text: `⚠️ Despausa: ${combinedItem}\nEsse grupo ainda nao esta mapeado pra uma loja - fala com o time de TI.`,
      ok: false,
    };
  }

  let okCount = 0;
  const epedResultados = [];

  for (const store of stores) {
    try {
      // Teste: so a Nazo Asa Sul tem integracao com o ePed configurada (ver
      // eped/integracao.js) - em qualquer outra loja isto devolve null e nao
      // faz chamada nenhuma. Antes desta integracao, despausa nunca mexia em
      // nada automaticamente (so registrava o pedido) - ver comentario da
      // funcao acima.
      const epedResultado = await despausarAutomaticamente(store.clientId, items);
      if (epedResultado) epedResultados.push(epedResultado);

      const ticketRef = await createTicketSafely(
        extracted,
        { type: 'DESPAUSA_MATERIAL', description: combinedItem },
        store.clientId
      );

      callLog.recordCall({
        ...baseEntry,
        status: 'processed',
        type: 'DESPAUSA_MATERIAL',
        reference: `Despausa: ${combinedItem} (${store.name})${ticketRef ? ` | Chamado ${ticketRef}` : ''}`,
      });

      okCount += 1;
    } catch (err) {
      const errorData = err.response?.data ?? err.message;
      console.error('[despausa:erro]', errorData);

      callLog.recordCall({
        ...baseEntry,
        status: 'error',
        type: 'DESPAUSA_MATERIAL',
        error: typeof errorData === 'string' ? errorData : JSON.stringify(errorData),
      });
    }
  }

  if (okCount === 0) {
    return {
      text: '⚠️ Nao consegui registrar a despausa automaticamente. Tente novamente em alguns minutos.',
      ok: false,
    };
  }

  return {
    text: formatConfirmation({
      emoji: '▶️',
      titulo: items.length > 1 ? 'Itens despausados com sucesso' : 'Item despausado com sucesso',
      items,
      rodape: linhaEped(epedResultados, 'desbloquear', 'desbloqueado(s)'),
    }),
    ok: true,
  };
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use(express.static(PUBLIC_DIR));

app.get('*', (_req, res) => {
  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexFile)) {
    return res.sendFile(indexFile);
  }
  res.status(404).send('Frontend nao encontrado. Rode "npm run build" em frontend/.');
});

/**
 * Confere no boot se da pra descobrir o LID do bot. Sem ele, NENHUMA mencao
 * casa e a automacao ignora todos os pedidos dos grupos - foi exatamente o que
 * aconteceu quando o WAHA parou de devolver `me.lid`: tres dias sem abrir
 * chamado, sem um unico erro no log, porque mensagem ignorada nao e erro.
 * Nunca derruba o boot.
 */
async function checkMentionTarget() {
  try {
    const lid = await getMyLid();
    if (lid) return console.log(`[mencao:ok] o bot responde a mencoes de "${lid}"`);

    console.error(
      '[mencao:SEM-LID] nao consegui descobrir o LID do bot - mencao em grupo chega como "<lid>@lid" ' +
        'e o telefone do TICKET_MENTION_NUMBER nunca casa com isso. A automacao vai ignorar TODOS os ' +
        'pedidos dos grupos ate isso ser resolvido.'
    );
  } catch (err) {
    console.error('[mencao:checagem-falhou]', err.response?.data ?? err.message);
  }
}

const server = app.listen(config.port, () => {
  console.log(`Webhook WAHA -> Chamados escutando na porta ${config.port}`);
  // Nao bloqueia o boot: so avisa alto no log se o modelo da Groq tiver sido
  // aposentado (ver checkGroqModel).
  checkGroqModel();
  checkMentionTarget();

  // Vigia a sessao do WhatsApp: quando ela cai, o WAHA para de mandar webhook
  // sem nenhum erro - sem isso a automacao fica muda e ninguem percebe.
  // Empurra a mudanca pro painel pela mesma stream SSE dos toggles.
  startWatchdog((health) => {
    callLog.broadcastStatus({ ...systemState.getState(), waha: health });
  });
});

/**
 * O callLog agrupa gravacoes em disco (ver store/callLog.js), entao um
 * `docker compose restart` perderia o ultimo segundo de historico sem esse
 * flush explicito.
 */
function shutdown(signal) {
  console.log(`[shutdown] recebido ${signal} - encerrando`);
  stopWatchdog();
  callLog.flush();
  server.close(() => process.exit(0));
  // Se alguma conexao (ex.: SSE do painel) nao fechar sozinha, nao fica preso.
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
