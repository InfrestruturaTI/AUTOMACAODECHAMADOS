const { one, many } = require('../db/pool');

/**
 * Agenda de eventos da loja.
 *
 * O evento nasce da Ordem de Servico em PDF que a coordenacao manda nos
 * grupos (ver os/parseOS e a ingestao no webhook), mas nada aqui depende
 * disso: gravar por outra via - uma API do sistema de OS, por exemplo - e so
 * chamar `registar` com os mesmos campos.
 */

const CAMPOS = `
  numero_os, unidade, cidade_uf, tipo, data_evento, inicio, termino,
  convidados, area,
  cliente_nome, cliente_documento, cliente_razao_social, cliente_endereco,
  cliente_telefone, cliente_email,
  coordenador_nome, coordenador_email, coordenador_telefone,
  pacote, cardapio, bebidas, restricoes,
  valor_pessoa, subtotal, taxa_servico, total_estimado, valor_sinal, saldo,
  forma_pagamento, data_pagamento, condicao_pagamento,
  status_pagamento, observacoes, recebido_por,
  os_media_url, ticket_id, enviado_por, origem
`;

/**
 * Grava a OS. A mesma OS reenviada no grupo - acontece bastante, quando a
 * coordenacao corrige um valor ou o numero de convidados - ATUALIZA o evento
 * em vez de criar outro na agenda.
 *
 * Devolve `{ evento, novo }` para quem chama saber se avisa "evento criado"
 * ou "evento atualizado".
 */
async function registar(dados, { mediaUrl = null, ticketId = null, enviadoPor = null } = {}) {
  const valores = [
    dados.numeroOs, dados.unidade, dados.cidadeUf, dados.tipo,
    dados.dataEvento, dados.inicio, dados.termino, dados.convidados, dados.area,
    dados.clienteNome, dados.clienteDocumento, dados.clienteRazaoSocial,
    dados.clienteEndereco, dados.clienteTelefone, dados.clienteEmail,
    dados.coordenadorNome, dados.coordenadorEmail, dados.coordenadorTelefone,
    dados.pacote, dados.cardapio, dados.bebidas, dados.restricoes,
    dados.valorPessoa, dados.subtotal, dados.taxaServico, dados.totalEstimado,
    dados.valorSinal, dados.saldo,
    dados.formaPagamento, dados.dataPagamento, dados.condicaoPagamento,
    dados.statusPagamento, dados.observacoes, dados.recebidoPor,
    mediaUrl, ticketId, enviadoPor,
    // Marca a procedencia: sem isto a reserva lida de um PDF ficava
    // indistinguivel da que alguem cadastrou a mao no painel.
    'OS_PDF',
  ];
  const marcadores = valores.map((_, i) => `$${i + 1}`).join(', ');

  // `xmax = 0` e o truque do Postgres para distinguir INSERT de UPDATE dentro
  // de um upsert: numa linha recem-inserida ele vale zero.
  const evento = await one(
    `INSERT INTO events (${CAMPOS})
     VALUES (${marcadores})
     ON CONFLICT (numero_os) DO UPDATE SET
       unidade = EXCLUDED.unidade, cidade_uf = EXCLUDED.cidade_uf,
       tipo = EXCLUDED.tipo, data_evento = EXCLUDED.data_evento,
       inicio = EXCLUDED.inicio, termino = EXCLUDED.termino,
       convidados = EXCLUDED.convidados, area = EXCLUDED.area,
       cliente_nome = EXCLUDED.cliente_nome,
       cliente_documento = EXCLUDED.cliente_documento,
       cliente_razao_social = EXCLUDED.cliente_razao_social,
       cliente_endereco = EXCLUDED.cliente_endereco,
       cliente_telefone = EXCLUDED.cliente_telefone,
       cliente_email = EXCLUDED.cliente_email,
       coordenador_nome = EXCLUDED.coordenador_nome,
       coordenador_email = EXCLUDED.coordenador_email,
       coordenador_telefone = EXCLUDED.coordenador_telefone,
       pacote = EXCLUDED.pacote, cardapio = EXCLUDED.cardapio,
       bebidas = EXCLUDED.bebidas, restricoes = EXCLUDED.restricoes,
       valor_pessoa = EXCLUDED.valor_pessoa,
       subtotal = EXCLUDED.subtotal,
       taxa_servico = EXCLUDED.taxa_servico,
       total_estimado = EXCLUDED.total_estimado,
       valor_sinal = EXCLUDED.valor_sinal,
       saldo = EXCLUDED.saldo,
       forma_pagamento = EXCLUDED.forma_pagamento,
       data_pagamento = EXCLUDED.data_pagamento,
       condicao_pagamento = EXCLUDED.condicao_pagamento,
       status_pagamento = EXCLUDED.status_pagamento,
       observacoes = EXCLUDED.observacoes,
       recebido_por = EXCLUDED.recebido_por,
       -- O anexo so e substituido se vier um novo: uma atualizacao por outra
       -- via nao deve apagar o PDF que ja esta ligado ao evento.
       os_media_url = COALESCE(EXCLUDED.os_media_url, events.os_media_url),
       ticket_id = COALESCE(EXCLUDED.ticket_id, events.ticket_id),
       enviado_por = COALESCE(EXCLUDED.enviado_por, events.enviado_por),
       origem = 'OS_PDF'
     RETURNING *, (xmax = 0) AS novo`,
    valores
  );

  return { evento, novo: evento.novo === true };
}

/**
 * Agenda. Por omissao mostra de HOJE em diante - uma agenda que abre no
 * passado nao serve para o que a equipa precisa, que e saber o que vem ai.
 */
function listar({ unidade = null, de = null, ate = null, passados = false, limite = 200 } = {}) {
  const condicoes = [];
  const params = [];

  if (de) {
    params.push(de);
    condicoes.push(`data_evento >= $${params.length}`);
  } else if (!passados) {
    condicoes.push('data_evento >= CURRENT_DATE');
  }
  if (ate) {
    params.push(ate);
    condicoes.push(`data_evento <= $${params.length}`);
  }
  if (unidade) {
    params.push(`%${unidade}%`);
    condicoes.push(`unidade ILIKE $${params.length}`);
  }

  params.push(limite);

  return many(
    `SELECT * FROM events
     ${condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : ''}
     ORDER BY data_evento ${passados ? 'DESC' : 'ASC'}, inicio ASC
     LIMIT $${params.length}`,
    params
  );
}

function buscarPorId(id) {
  return one('SELECT * FROM events WHERE id = $1', [id]);
}

/**
 * O espaco ja esta ocupado nesse dia e horario?
 *
 * Devolve o evento que choca, ou null. Existe alem da restricao do banco
 * porque o erro do Postgres nao diz COM QUAL evento foi o choque - e e isso
 * que o atendente precisa de saber para falar com o cliente ("o Salao A ja
 * esta com a festa da Ativa das 19h as 23h").
 *
 * Evento cancelado nao ocupa espaco. Sem termino, assume-se 4 horas, que e a
 * duracao tipica aqui - deixar sem fim significaria bloquear o dia inteiro.
 */
function conflito({ unidade, area, dataEvento, inicio, termino, ignorarId = null }) {
  if (!area) return null;
  return one(
    `SELECT id, numero_os, cliente_nome, cliente_razao_social, inicio, termino, status
       FROM events
      WHERE status <> 'CANCELADO'
        AND area IS NOT NULL
        AND upper(unidade) = upper($1)
        AND upper(area) = upper($2)
        AND data_evento = $3
        AND ($6::uuid IS NULL OR id <> $6)
        AND tsrange(
              ('2000-01-01'::date + inicio)::timestamp,
              COALESCE(
                ('2000-01-01'::date + termino)::timestamp
                  + CASE WHEN termino <= inicio THEN interval '1 day' ELSE interval '0' END,
                ('2000-01-01'::date + inicio)::timestamp + interval '4 hours'),
              '[)')
            && tsrange(
              ('2000-01-01'::date + $4::time)::timestamp,
              COALESCE(
                ('2000-01-01'::date + $5::time)::timestamp
                  + CASE WHEN $5::time <= $4::time THEN interval '1 day' ELSE interval '0' END,
                ('2000-01-01'::date + $4::time)::timestamp + interval '4 hours'),
              '[)')
      LIMIT 1`,
    [unidade, area, dataEvento, inicio, termino ?? null, ignorarId]
  );
}

// Campos que o painel pode gravar numa reserva. Tudo o que nao esta aqui -
// numero da OS, origem, o PDF - nao se mexe a mao.
const EDITAVEIS = {
  unidade: 'unidade',
  cidadeUf: 'cidade_uf',
  tipo: 'tipo',
  dataEvento: 'data_evento',
  inicio: 'inicio',
  termino: 'termino',
  convidados: 'convidados',
  area: 'area',
  clienteNome: 'cliente_nome',
  clienteDocumento: 'cliente_documento',
  clienteRazaoSocial: 'cliente_razao_social',
  clienteEndereco: 'cliente_endereco',
  clienteTelefone: 'cliente_telefone',
  clienteEmail: 'cliente_email',
  coordenadorNome: 'coordenador_nome',
  coordenadorEmail: 'coordenador_email',
  coordenadorTelefone: 'coordenador_telefone',
  pacote: 'pacote',
  cardapio: 'cardapio',
  bebidas: 'bebidas',
  restricoes: 'restricoes',
  valorPessoa: 'valor_pessoa',
  subtotal: 'subtotal',
  taxaServico: 'taxa_servico',
  totalEstimado: 'total_estimado',
  valorSinal: 'valor_sinal',
  saldo: 'saldo',
  sinalPagoEm: 'sinal_pago_em',
  formaPagamento: 'forma_pagamento',
  dataPagamento: 'data_pagamento',
  condicaoPagamento: 'condicao_pagamento',
  statusPagamento: 'status_pagamento',
  status: 'status',
  observacoes: 'observacoes',
};

/** Cria a reserva. Quem chama ja verificou o choque de espaco. */
function criar(dados, userId) {
  const colunas = [];
  const valores = [];
  for (const [campo, coluna] of Object.entries(EDITAVEIS)) {
    if (dados[campo] === undefined) continue;
    colunas.push(coluna);
    valores.push(dados[campo]);
  }
  colunas.push('origem', 'criado_por');
  valores.push('MANUAL', userId);

  const marcadores = valores.map((_, i) => `$${i + 1}`).join(', ');
  return one(
    `INSERT INTO events (${colunas.join(', ')}) VALUES (${marcadores}) RETURNING *`,
    valores
  );
}

/** Atualiza so os campos enviados - o resto fica como esta. */
function atualizar(id, dados) {
  const partes = [];
  const valores = [id];
  for (const [campo, coluna] of Object.entries(EDITAVEIS)) {
    if (dados[campo] === undefined) continue;
    valores.push(dados[campo]);
    partes.push(`${coluna} = $${valores.length}`);
  }
  if (!partes.length) return buscarPorId(id);

  return one(`UPDATE events SET ${partes.join(', ')} WHERE id = $1 RETURNING *`, valores);
}

/**
 * Espacos ja usados numa loja - alimenta a lista do formulario, para o mesmo
 * salao nao ser gravado como "Salao A", "SALAO A" e "salão a".
 */
function espacos(unidade = null) {
  if (unidade) {
    return many(
      `SELECT DISTINCT ON (upper(area)) area
         FROM events
        WHERE area IS NOT NULL AND upper(unidade) = upper($1)
        ORDER BY upper(area), area`,
      [unidade]
    );
  }
  return many(
    `SELECT DISTINCT ON (upper(area)) area
       FROM events WHERE area IS NOT NULL
      ORDER BY upper(area), area`
  );
}

/**
 * As lojas que ja tem evento - alimenta o filtro da agenda.
 *
 * Agrupado SEM diferenciar maiusculas: a mesma loja vem escrita "CAJU LIMÃO
 * SP" numa OS e "Caju Limão SP" noutra, e sem isto o filtro mostrava a mesma
 * loja duas vezes, cada uma com metade dos eventos.
 */
function unidades() {
  return many(
    `SELECT DISTINCT ON (upper(unidade)) unidade
       FROM events
      ORDER BY upper(unidade), unidade`
  );
}

/** Numeros do topo da agenda: o que vem ai, e quanto. */
function resumo() {
  return one(
    `SELECT
       COUNT(*) FILTER (WHERE data_evento = CURRENT_DATE)::int              AS hoje,
       COUNT(*) FILTER (WHERE data_evento > CURRENT_DATE
                          AND data_evento <= CURRENT_DATE + 7)::int         AS proximos_7_dias,
       COUNT(*) FILTER (WHERE data_evento >= CURRENT_DATE)::int             AS futuros,
       COALESCE(SUM(convidados) FILTER (WHERE data_evento >= CURRENT_DATE), 0)::int
                                                                            AS convidados_futuros,
       COALESCE(SUM(total_estimado) FILTER (WHERE data_evento >= CURRENT_DATE), 0)::numeric
                                                                            AS valor_futuro
     FROM events`
  );
}

module.exports = {
  registar,
  criar,
  atualizar,
  conflito,
  listar,
  buscarPorId,
  espacos,
  unidades,
  resumo,
};
