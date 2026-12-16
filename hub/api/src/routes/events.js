const express = require('express');
const eventoService = require('../services/eventoService');
const { requireAuth } = require('../middleware/auth');
const { emitirParaAgentes } = require('../realtime/io');

const router = express.Router();
router.use(requireAuth);

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}(:\d{2})?$/;
const STATUS = ['PRE_RESERVA', 'CONFIRMADO', 'REALIZADO', 'CANCELADO'];

/**
 * Valida e normaliza o que o painel mandou.
 *
 * Devolve `{ erro }` ou `{ dados }`. Numero vazio tem de virar null e nao 0:
 * "nao sei o valor ainda" e "o valor e zero" sao coisas diferentes, e gravar
 * zero poria R$ 0,00 no total da agenda.
 */
function validar(corpo, { parcial = false } = {}) {
  const d = {};
  const texto = (v, max = 400) =>
    v === undefined ? undefined : v === null || String(v).trim() === ''
      ? null
      : String(v).trim().slice(0, max);
  const numero = (v) =>
    v === undefined ? undefined : v === null || String(v).trim() === '' ? null : Number(v);

  for (const campo of [
    'unidade', 'cidadeUf', 'tipo', 'area', 'clienteNome', 'clienteDocumento',
    'clienteRazaoSocial', 'clienteEndereco', 'clienteTelefone', 'clienteEmail',
    'coordenadorNome', 'coordenadorEmail', 'pacote', 'formaPagamento',
    'condicaoPagamento', 'statusPagamento',
  ]) {
    d[campo] = texto(corpo[campo]);
  }
  for (const campo of ['cardapio', 'bebidas', 'restricoes', 'observacoes']) {
    d[campo] = texto(corpo[campo], 4000);
  }
  for (const campo of ['convidados', 'valorPessoa', 'totalEstimado', 'valorSinal']) {
    d[campo] = numero(corpo[campo]);
    if (d[campo] !== undefined && d[campo] !== null && !Number.isFinite(d[campo])) {
      return { erro: `${campo} precisa ser um número` };
    }
    if (typeof d[campo] === 'number' && d[campo] < 0) {
      return { erro: `${campo} não pode ser negativo` };
    }
  }

  if (corpo.dataEvento !== undefined) {
    if (!DATA.test(String(corpo.dataEvento))) return { erro: 'data inválida (use AAAA-MM-DD)' };
    d.dataEvento = String(corpo.dataEvento);
  }
  for (const campo of ['inicio', 'termino']) {
    if (corpo[campo] === undefined) continue;
    const v = corpo[campo];
    if (v === null || String(v).trim() === '') {
      d[campo] = null;
    } else if (!HORA.test(String(v))) {
      return { erro: `${campo} inválido (use HH:MM)` };
    } else {
      d[campo] = String(v).slice(0, 5);
    }
  }
  if (corpo.status !== undefined) {
    if (!STATUS.includes(corpo.status)) return { erro: 'status inválido' };
    d.status = corpo.status;
  }
  // Marcar o sinal como pago é o gesto que confirma a reserva; a data fica
  // registada para depois se saber QUANDO o espaço passou a estar preso.
  if (corpo.sinalPago !== undefined) {
    d.sinalPagoEm = corpo.sinalPago ? new Date().toISOString() : null;
  }

  if (!parcial) {
    for (const [campo, nome] of [
      ['unidade', 'a loja'], ['dataEvento', 'a data'], ['inicio', 'a hora de início'],
      ['clienteNome', 'o nome do cliente'],
    ]) {
      if (!d[campo]) return { erro: `Informe ${nome}.` };
    }
  }
  if (d.inicio === null) return { erro: 'Informe a hora de início.' };

  for (const k of Object.keys(d)) if (d[k] === undefined) delete d[k];
  return { dados: d };
}

/**
 * O driver devolve DATE como objeto Date e TIME como texto. Um `String(...)`
 * ingénuo no Date dava "Sun Mar 14 2027..." e, cortado, "Sun Mar 14" - uma
 * data que o Postgres recusa. Daí esta normalização existir.
 */
function comoDataISO(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor).slice(0, 10);
}

function comoHora(valor) {
  return valor ? String(valor).slice(0, 5) : null;
}

/** Resposta de espaço ocupado, com o evento que está no caminho. */
function respostaDeChoque(res, choque) {
  const quem = choque.cliente_razao_social || choque.cliente_nome || 'outro evento';
  const ate = choque.termino ? ` às ${String(choque.termino).slice(0, 5)}` : '';
  return res.status(409).json({
    error:
      `Este espaço já está reservado nesse horário: ${quem}, ` +
      `das ${String(choque.inicio).slice(0, 5)}${ate}.`,
    conflito: choque,
  });
}

/**
 * Agenda. Sem parametros traz de hoje em diante, que e o que a equipa da loja
 * precisa ver ao abrir.
 */
router.get('/', async (req, res, next) => {
  try {
    const { unidade = null, de = null, ate = null, passados = 'false' } = req.query;
    for (const [nome, valor] of [['de', de], ['ate', ate]]) {
      if (valor && !DATA.test(String(valor))) {
        return res.status(400).json({ error: `${nome} invalido (use AAAA-MM-DD)` });
      }
    }

    const events = await eventoService.listar({
      unidade: unidade ? String(unidade).slice(0, 80) : null,
      de,
      ate,
      passados: passados === 'true',
      limite: Math.min(Number(req.query.limit) || 200, 500),
    });
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

router.get('/summary', async (_req, res, next) => {
  try {
    res.json({ summary: await eventoService.resumo() });
  } catch (err) {
    next(err);
  }
});

router.get('/units', async (_req, res, next) => {
  try {
    const unidades = await eventoService.unidades();
    res.json({ units: unidades.map((u) => u.unidade) });
  } catch (err) {
    next(err);
  }
});

router.get('/spaces', async (req, res, next) => {
  try {
    const lista = await eventoService.espacos(req.query.unidade ?? null);
    res.json({ spaces: lista.map((e) => e.area) });
  } catch (err) {
    next(err);
  }
});

/** Nova reserva. O espaço é verificado ANTES de gravar. */
router.post('/', async (req, res, next) => {
  try {
    const { erro, dados } = validar(req.body ?? {});
    if (erro) return res.status(400).json({ error: erro });

    const choque = await eventoService.conflito(dados);
    if (choque) return respostaDeChoque(res, choque);

    const event = await eventoService.criar(dados, req.user.id);
    emitirParaAgentes('event:upserted', event);
    res.status(201).json({ event });
  } catch (err) {
    // A restrição do banco é a rede de segurança para duas reservas
    // simultâneas, que passam as duas pela verificação acima.
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Este espaço acabou de ser reservado por outra pessoa.' });
    }
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const atual = await eventoService.buscarPorId(req.params.id);
    if (!atual) return res.status(404).json({ error: 'evento nao encontrado' });

    const { erro, dados } = validar(req.body ?? {}, { parcial: true });
    if (erro) return res.status(400).json({ error: erro });

    // O choque é calculado com a versão JÁ alterada - mudar só a hora também
    // pode pôr o evento em cima de outro.
    const futuro = {
      unidade: dados.unidade ?? atual.unidade,
      area: dados.area !== undefined ? dados.area : atual.area,
      dataEvento: dados.dataEvento ?? comoDataISO(atual.data_evento),
      inicio: dados.inicio ?? comoHora(atual.inicio),
      termino: dados.termino !== undefined ? dados.termino : comoHora(atual.termino),
      ignorarId: atual.id,
    };
    if ((dados.status ?? atual.status) !== 'CANCELADO') {
      const choque = await eventoService.conflito(futuro);
      if (choque) return respostaDeChoque(res, choque);
    }

    const event = await eventoService.atualizar(req.params.id, dados);
    emitirParaAgentes('event:upserted', event);
    res.json({ event });
  } catch (err) {
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Este espaço acabou de ser reservado por outra pessoa.' });
    }
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const event = await eventoService.buscarPorId(req.params.id);
    if (!event) return res.status(404).json({ error: 'evento nao encontrado' });
    res.json({ event });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
