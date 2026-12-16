const express = require('express');
const systemState = require('../store/systemState');
const callLog = require('../store/callLog');
const auth = require('../auth/session');
const { getSessionHealth } = require('../waha/sessionWatchdog');
const { listUsers, listOpenTickets, finalizeOpenTickets } = require('../ticketing/ticketClosingService');
const { suggestResolutionText } = require('../pipeline/suggestResolution');
const {
  listGroups,
  broadcastToGroups,
  sendTestMessage,
  MENSAGEM_PADRAO,
  NUMERO_TESTE_PADRAO,
} = require('../waha/broadcast');
const {
  LEMBRETE_PADRAO,
  listarGruposDeLoja,
  gruposParaLembrete,
  extrairContagem,
  enviarLembrete,
} = require('../tablets/tabletCountService');
const {
  montarAbertura,
  montarEncerramento,
  dispararBlocos,
  DELAY_MIN_MS,
  DELAY_MAX_MS,
} = require('../plantao/plantaoService');
const periodo = require('../tablets/extracaoPeriodo');
const {
  listarGrupos: listarGruposDaSessao,
  enviarParaGrupos,
  DELAY_MIN_MS: ENVIO_DELAY_MIN,
  DELAY_MAX_MS: ENVIO_DELAY_MAX,
} = require('../waha/envioLivre');

const router = express.Router();

/**
 * Estado completo mostrado no painel. Junta os toggles (chamados/pausas) com a
 * saude da sessao do WhatsApp - de nada serve o toggle estar "ativado" se a
 * sessao caiu e nenhuma mensagem esta chegando.
 */
function buildStatus() {
  return {
    ...systemState.getState(),
    waha: getSessionHealth(),
    limitesResponsaveis: { min: systemState.MIN_RESPONSAVEIS, max: systemState.MAX_RESPONSAVEIS },
  };
}
const MAX_LIMIT = 200;

/**
 * Selecao invalida e erro de quem chamou (400), nao falha do WhatsApp (502).
 * Sem isso, "marque pelo menos um grupo" aparece no painel como se a sessao
 * tivesse caido.
 */
function statusDoErro(err) {
  return err?.codigo === 'selecao' ? 400 : 502;
}

/**
 * Login sem limite de tentativas, a pedido do time: o bloqueio de 5 tentativas
 * por 10 minutos travava quem errava a senha algumas vezes seguidas e deixava a
 * pessoa de fora do painel justamente na hora de usar.
 *
 * O que se perde: nada impede mais tentar senha em sequencia. Vale lembrar que
 * a senha e unica, compartilhada, de 8 caracteres, e o painel responde em HTTP
 * na rede da loja - quem alcanca a rede pode tentar a vontade. Se um dia isso
 * incomodar, o caminho e um limite folgado (umas 50 tentativas por minuto, que
 * nenhum humano atinge) em vez do bloqueio curto que existia aqui.
 */
router.post('/login', (req, res) => {
  if (!auth.checkPassword(req.body?.password)) {
    return res.status(401).json({ error: 'senha incorreta' });
  }

  auth.setSessionCookie(req, res);
  res.json({ authenticated: true });
});

router.post('/logout', (req, res) => {
  auth.clearSessionCookie(req, res);
  res.json({ authenticated: false });
});

// Usada pelo frontend no boot pra saber se mostra o painel ou a tela de login.
router.get('/me', (req, res) => {
  res.json({ authenticated: auth.isAuthenticated(req) });
});

// Tudo daqui pra baixo exige sessao valida.
router.use(auth.requireAuth);

router.get('/status', (_req, res) => {
  res.json(buildStatus());
});

router.post('/status', (req, res) => {
  const { chamados, pausas } = req.body ?? {};

  if (chamados === undefined && pausas === undefined) {
    return res.status(400).json({ error: 'informe "chamados" e/ou "pausas" (boolean)' });
  }
  if (chamados !== undefined && typeof chamados !== 'boolean') {
    return res.status(400).json({ error: 'campo "chamados" deve ser boolean' });
  }
  if (pausas !== undefined && typeof pausas !== 'boolean') {
    return res.status(400).json({ error: 'campo "pausas" deve ser boolean' });
  }

  if (chamados !== undefined) systemState.setChamadosEnabled(chamados);
  if (pausas !== undefined) systemState.setPausasEnabled(pausas);

  const state = buildStatus();
  callLog.broadcastStatus(state);
  res.json(state);
});

/** Usuarios que podem ser escolhidos como responsaveis no modal. */
router.get('/users', async (_req, res) => {
  try {
    res.json({ users: await listUsers(), ...limitesResponsaveis() });
  } catch (err) {
    console.error('[users:erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'nao consegui buscar os usuarios do sistema de chamados' });
  }
});

function limitesResponsaveis() {
  return { min: systemState.MIN_RESPONSAVEIS, max: systemState.MAX_RESPONSAVEIS };
}

/** Salva a dupla responsavel escolhida no painel (persiste no state.json). */
router.post('/responsaveis', (req, res) => {
  try {
    const state = systemState.setResponsaveis(req.body?.responsaveis);
    const full = buildStatus();
    callLog.broadcastStatus(full);
    res.json({ responsaveis: state.responsaveis });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Quantos chamados o botao "Finalizar chamados" vai fechar - mostrado no modal. */
router.get('/chamados/abertos', async (_req, res) => {
  try {
    const abertos = await listOpenTickets();
    res.json({
      total: abertos.length,
      chamados: abertos.map((t) => ({
        ticket_number: t.ticket_number,
        description: t.description,
        created_at: t.created_at,
        loja: t.clients?.name ?? null,
      })),
    });
  } catch (err) {
    console.error('[chamados:erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'nao consegui listar os chamados abertos' });
  }
});

/**
 * Rascunho de resolucao sugerido pela IA pra UM chamado - nunca a decisao
 * final. So devolve o texto; quem aprova (e grava a aprovacao no motivo) e o
 * atendente, no painel (ver FinalizarModal.jsx).
 */
router.post('/chamados/:ticketNumber/sugerir-motivo', async (req, res) => {
  const ticketNumber = Number(req.params.ticketNumber);
  if (!Number.isInteger(ticketNumber)) {
    return res.status(400).json({ error: 'numero de chamado invalido' });
  }

  try {
    const abertos = await listOpenTickets();
    const ticket = abertos.find((t) => t.ticket_number === ticketNumber);
    if (!ticket) return res.status(404).json({ error: 'chamado nao encontrado entre os abertos' });

    const sugestao = await suggestResolutionText(ticket);
    res.json({ sugestao });
  } catch (err) {
    console.error(`[chamados:sugestao-erro] #${ticketNumber}`, err.response?.data ?? err.message);
    res.status(502).json({ error: 'a IA nao respondeu - escreva o motivo manualmente' });
  }
});

/**
 * Finaliza todos os chamados abertos distribuindo entre os responsaveis. Aceita
 * os responsaveis no corpo (o modal manda a selecao atual) e, se vierem, salva
 * como padrao pra proxima vez.
 */
router.post('/chamados/finalizar', async (req, res) => {
  let responsaveis;

  try {
    responsaveis = req.body?.responsaveis;
    if (responsaveis !== undefined) systemState.setResponsaveis(responsaveis);
    responsaveis = systemState.getResponsaveis();
    if (responsaveis.length === 0) throw new Error('Selecione pelo menos 1 responsavel.');
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    // `motivos` e obrigatorio - um texto por chamado (chave = ticket_number),
    // escrito pelo operador responsavel. finalizeOpenTickets recusa o lote
    // inteiro se faltar motivo em qualquer chamado aberto.
    const motivos = req.body?.motivos && typeof req.body.motivos === 'object' ? req.body.motivos : {};
    const resultado = await finalizeOpenTickets({ responsaveis, motivos });
    callLog.broadcastStatus(buildStatus());
    res.json(resultado);
  } catch (err) {
    // Motivo faltando e erro de quem chamou (400), nao falha do Supabase (502) -
    // mesma logica do statusDoErro usado no broadcast/envio avulso.
    if (err.codigo === 'motivo-faltando') return res.status(400).json({ error: err.message });
    console.error('[chamados:finalizar-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'falha ao finalizar os chamados' });
  }
});

/** Grupos que vao receber o disparo + o texto padrao, mostrados no modal. */
router.get('/broadcast', (_req, res) => {
  res.json({
    grupos: listGroups(),
    mensagemPadrao: MENSAGEM_PADRAO,
    numeroTeste: NUMERO_TESTE_PADRAO,
    whatsappOk: getSessionHealth().healthy,
  });
});

/** Manda a mensagem so pra um numero, pra conferir o texto antes do disparo. */
router.post('/broadcast/teste', async (req, res) => {
  const texto = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : '';
  if (!texto) return res.status(400).json({ error: 'a mensagem nao pode estar vazia' });

  try {
    res.json(await sendTestMessage({ numero: req.body?.numero, mensagem: texto }));
  } catch (err) {
    console.error('[broadcast:teste-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: err.response?.data?.message ?? err.message });
  }
});

/**
 * Dispara a mesma mensagem em todos os grupos mapeados. Sempre com o texto que
 * veio do painel - quem aperta o botao ve exatamente o que vai ser enviado.
 */
router.post('/broadcast', async (req, res) => {
  const texto = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : '';
  if (!texto) return res.status(400).json({ error: 'a mensagem nao pode estar vazia' });

  try {
    // `grupos` ausente = todos os destinos, que era o comportamento antes de
    // existir marcacao. Vindo do painel, e a lista marcada na tela.
    res.json(await broadcastToGroups(texto, req.body?.grupos ?? null));
  } catch (err) {
    console.error('[broadcast:erro]', err.message);
    res.status(statusDoErro(err)).json({ error: err.message });
  }
});

/* ------------------------------- envio avulso ----------------------------- */

/** Todos os grupos da sessao, pra escolher no modal de "Enviar mensagem". */
router.get('/mensagem', async (_req, res) => {
  try {
    res.json({
      grupos: await listarGruposDaSessao(),
      numeroTeste: NUMERO_TESTE_PADRAO,
      whatsappOk: getSessionHealth().healthy,
      intervaloSegundos: { min: ENVIO_DELAY_MIN / 1000, max: ENVIO_DELAY_MAX / 1000 },
    });
  } catch (err) {
    console.error('[envio:grupos-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'nao consegui listar os grupos do WhatsApp' });
  }
});

/** Manda a mensagem avulsa nos grupos marcados. */
router.post('/mensagem', async (req, res) => {
  const texto = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : '';
  if (!texto) return res.status(400).json({ error: 'a mensagem nao pode estar vazia' });

  try {
    res.json(await enviarParaGrupos(texto, req.body?.grupos ?? null));
  } catch (err) {
    console.error('[envio:erro]', err.message);
    res.status(statusDoErro(err)).json({ error: err.message });
  }
});

/* --------------------------- abertura/encerramento ------------------------ */

/**
 * Textos e destinos do plantao. `tipo` = abrir | encerrar.
 *
 * Ja vem com a dupla do dia preenchida e a variacao de texto que sairia hoje
 * selecionada - o painel abre mostrando exatamente o que o script das 10h (ou
 * das 22h) mandaria, e dai a pessoa ajusta se quiser.
 */
router.get('/plantao/:tipo(abrir|encerrar)', async (req, res) => {
  try {
    const dados = req.params.tipo === 'abrir' ? await montarAbertura() : await montarEncerramento();
    res.json({
      ...dados,
      tipo: req.params.tipo,
      numeroTeste: NUMERO_TESTE_PADRAO,
      whatsappOk: getSessionHealth().healthy,
      intervaloSegundos: { min: DELAY_MIN_MS / 1000, max: DELAY_MAX_MS / 1000 },
    });
  } catch (err) {
    console.error('[plantao:carregar-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'nao consegui carregar os grupos do plantao' });
  }
});

/** Manda um dos textos so pra um numero, pra conferir antes do disparo. */
router.post('/plantao/teste', async (req, res) => {
  const texto = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim() : '';
  if (!texto) return res.status(400).json({ error: 'a mensagem nao pode estar vazia' });

  try {
    res.json(await sendTestMessage({ numero: req.body?.numero, mensagem: texto }));
  } catch (err) {
    console.error('[plantao:teste-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: err.response?.data?.message ?? err.message });
  }
});

/**
 * Dispara os blocos marcados no painel. Sempre com o texto que veio de la -
 * quem aperta o botao ve exatamente o que vai ser enviado.
 */
router.post('/plantao/disparar', async (req, res) => {
  try {
    res.json(await dispararBlocos(req.body?.blocos));
  } catch (err) {
    console.error('[plantao:disparo-erro]', err.message);
    res.status(statusDoErro(err)).json({ error: err.message });
  }
});

/* ------------------------------ contagem de tablets ----------------------- */

// Guarda a ultima extracao pra o modal abrir mostrando o resultado de sempre em
// vez de uma tela vazia: a varredura leva ~25s (sao ~70 grupos) e nao da pra
// pagar isso toda vez que alguem abre a janela.
let ultimaContagem = null;

/** Lembrete atual (editado ou padrao) + grupos que vao receber. */
router.get('/tablets', async (_req, res) => {
  try {
    const todos = await listarGruposDeLoja();
    // `grupos` sao os DESTINOS do lembrete (um por loja); a extracao le todos.
    const destinos = gruposParaLembrete(todos);
    res.json({
      lembrete: systemState.getLembreteTablets() ?? LEMBRETE_PADRAO,
      lembretePadrao: LEMBRETE_PADRAO,
      personalizado: Boolean(systemState.getLembreteTablets()),
      grupos: destinos.map((g) => ({ id: g.id, label: g.name, lojas: g.lojas.map((l) => l.sigla) })),
      gruposVarredura: todos.length,
      numeroTeste: NUMERO_TESTE_PADRAO,
      whatsappOk: getSessionHealth().healthy,
      ultimaContagem,
    });
  } catch (err) {
    console.error('[tablets:grupos-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: 'nao consegui listar os grupos no WhatsApp' });
  }
});

/** Salva o texto do lembrete pra ele voltar igual no proximo disparo. */
router.put('/tablets/lembrete', (req, res) => {
  try {
    systemState.setLembreteTablets(req.body?.lembrete);
    res.json({ lembrete: systemState.getLembreteTablets() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Manda o lembrete so pra um numero, pra conferir o texto antes do disparo. */
router.post('/tablets/lembrete/teste', async (req, res) => {
  const texto = typeof req.body?.lembrete === 'string' ? req.body.lembrete.trim() : '';
  if (!texto) return res.status(400).json({ error: 'o lembrete nao pode estar vazio' });

  try {
    res.json(await sendTestMessage({ numero: req.body?.numero, mensagem: texto }));
  } catch (err) {
    console.error('[tablets:teste-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: err.response?.data?.message ?? err.message });
  }
});

/**
 * Dispara o lembrete de contagem nos grupos de loja. O texto vem do painel, ja
 * personalizado - e salvo junto, pro proximo disparo comecar dele.
 */
router.post('/tablets/lembrete', async (req, res) => {
  const texto = typeof req.body?.lembrete === 'string' ? req.body.lembrete.trim() : '';
  if (!texto) return res.status(400).json({ error: 'o lembrete nao pode estar vazio' });

  try {
    systemState.setLembreteTablets(texto);
    res.json(await enviarLembrete(texto, req.body?.grupos ?? null));
  } catch (err) {
    console.error('[tablets:lembrete-erro]', err.message);
    res.status(statusDoErro(err)).json({ error: err.message });
  }
});

/**
 * Le a contagem direto das mensagens dos grupos.
 *
 * Demorado de proposito (varre ~70 grupos), entao o resultado fica guardado em
 * `ultimaContagem` e o painel mostra ele ate alguem pedir uma extracao nova.
 */
/* --------------------- extracao de periodo (tarefa longa) ----------------- */

/** Estado da extracao de periodo - o painel pergunta de tempos em tempos. */
router.get('/tablets/periodo', (_req, res) => {
  res.json(periodo.estado());
});

/** Comeca a varredura. Responde na hora; o trabalho segue em segundo plano. */
router.post('/tablets/periodo', (req, res) => {
  try {
    res.json(periodo.iniciar({ de: req.body?.de, ate: req.body?.ate }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Para a varredura em andamento - ela atrapalha a operacao se o WAHA apertar. */
router.delete('/tablets/periodo', (_req, res) => {
  try {
    res.json(periodo.cancelar());
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** A planilha do periodo ja extraido (.xlsx, abre no Google Planilhas). */
router.get('/tablets/periodo/planilha', (_req, res) => {
  try {
    const { de, ate } = periodo.estado();
    const arquivo = periodo.planilha();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="tablets-${de}-a-${ate}.xlsx"`);
    res.send(arquivo);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/tablets/extrair', async (req, res) => {
  // As duas varreduras disputam o mesmo WhatsApp: juntas, cada leitura passa de
  // um minuto e o painel parece travado. Melhor recusar com motivo claro do que
  // deixar a pessoa esperando sem saber por que.
  if (periodo.estaRodando()) {
    return res.status(409).json({
      error: 'Ha uma extracao de periodo em andamento. Pare ela na aba "Periodo e planilha" ou espere terminar.',
    });
  }

  try {
    ultimaContagem = await extrairContagem({ dias: req.body?.dias });
    res.json(ultimaContagem);
  } catch (err) {
    console.error('[tablets:extracao-erro]', err.response?.data ?? err.message);
    res.status(502).json({ error: err.message });
  }
});

router.get('/calls', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, MAX_LIMIT);
  res.json({ calls: callLog.listCalls(limit) });
});

router.get('/calls/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write('\n');

  const unsubscribe = callLog.subscribe(res);
  req.on('close', unsubscribe);
});

module.exports = router;
