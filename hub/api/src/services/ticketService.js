const { one, many } = require('../db/pool');

// Forma unica do ticket devolvido pela API: junta contacto, atendente e uma
// previa da ultima mensagem, que e o que a caixa de entrada precisa mostrar.
const SELECT_TICKET = `
  SELECT t.*,
         c.phone_number,
         c.wa_chat_id,
         c.name        AS contact_name,
         c.is_group    AS is_group,
         c.tags        AS contact_tags,
         av.media_url  AS contact_avatar,
         u.name        AS assigned_user_name,
         -- Uma subconsulta lateral so, em vez de uma por campo: a previa
         -- precisa de tres coisas da MESMA ultima mensagem.
         ultima.content        AS last_message,
         ultima.sender_type    AS last_sender_type,
         -- Sem isto, foto sem legenda aparecia como "Sem mensagens" na lista,
         -- porque o conteudo de texto e vazio.
         ultima.media_mimetype AS last_media_mimetype,
         ultima.author_name    AS last_author_name
    FROM tickets t
    JOIN contacts c ON c.id = t.contact_id
    LEFT JOIN avatars av ON av.wa_chat_id = c.wa_chat_id
    LEFT JOIN users u ON u.id = t.assigned_user_id
    LEFT JOIN LATERAL (
         SELECT m.content, m.sender_type, m.media_mimetype, m.author_name
           FROM messages m
          WHERE m.ticket_id = t.id
          ORDER BY m.created_at DESC
          LIMIT 1
    ) ultima ON true
`;

/**
 * Devolve o ticket aberto do contacto, criando um PENDING se nao houver.
 *
 * O ON CONFLICT aponta pro indice parcial `tickets_um_aberto_por_contacto`:
 * duas mensagens do mesmo cliente chegando ao mesmo tempo nao conseguem abrir
 * dois tickets, mesmo em transacoes concorrentes.
 */
function abrirOuRecuperar(contactId, executor) {
  return executor.one(
    `WITH novo AS (
       INSERT INTO tickets (contact_id, status)
       VALUES ($1, 'PENDING')
       ON CONFLICT (contact_id) WHERE status <> 'CLOSED' DO NOTHING
       RETURNING *
     )
     SELECT * FROM novo
     UNION ALL
     SELECT * FROM tickets WHERE contact_id = $1 AND status <> 'CLOSED'
     LIMIT 1`,
    [contactId]
  );
}

/**
 * Mesmo que abrirOuRecuperar, mas fora de transacao - usado por quem abre uma
 * conversa a partir do painel (ver a rota /start), onde nao ha mais nada para
 * gravar junto.
 */
function abrirPara(contactId) {
  return abrirOuRecuperar(contactId, { one });
}

function buscarPorId(id) {
  return one(`${SELECT_TICKET} WHERE t.id = $1`, [id]);
}

/**
 * Caixa de entrada. `status` e `assigned` sao opcionais; `assigned='me'` usa o
 * utilizador do pedido e `assigned='none'` traz a fila sem dono.
 *
 * `tipo` separa conversa privada de grupo. O padrao e 'privado' de proposito:
 * a empresa tem centenas de grupos operacionais e, misturados, eles afogariam
 * o atendimento 1:1 - que e para o que este painel existe.
 */
function listar({
  status = null,
  assigned = null,
  tipo = 'todos',
  arquivadas = 'nao',
  incluirFechadas = false,
  naoLidas = false,
  busca = '',
  userId = null,
  limite = 100,
}) {
  const condicoes = [];
  const params = [];

  // Fixadas no topo, depois a conversa mais recente. Em busca esta ordem e
  // trocada por relevancia - ver abaixo.
  let ordenacao = 't.pinned_at IS NULL, t.pinned_at DESC, t.last_message_at DESC';

  /**
   * Busca livre da caixa de procura: nome do contacto, numero, etiqueta,
   * atendente, ou o TEXTO de qualquer mensagem da conversa.
   *
   * ILIKE sem indice e de proposito - sao dezenas de conversas e milhares de
   * mensagens, nao milhoes. Se um dia doer, o caminho e pg_trgm.
   */
  const termo = busca.trim();
  if (termo) {
    params.push(`%${termo}%`);
    const p = `$${params.length}`;
    // Numero digitado com mascara ("(62) 99999-9999") nunca casaria com o que
    // esta gravado, que e so digitos - por isso vai uma versao limpa tambem.
    params.push(termo.replace(/\D/g, ''));
    const digitos = `$${params.length}`;

    condicoes.push(
      `(c.name ILIKE ${p}
        OR u.name ILIKE ${p}
        OR array_to_string(c.tags, ' ') ILIKE ${p}
        OR (${digitos} <> '' AND c.phone_number LIKE '%' || ${digitos} || '%')
        OR EXISTS (SELECT 1 FROM messages m2
                    WHERE m2.ticket_id = t.id AND m2.content ILIKE ${p}))`
    );

    // Quem escreve um nome quer a PESSOA, nao os dez grupos onde o nome foi
    // mencionado. Acerto em contacto vem primeiro; o resto fica abaixo.
    ordenacao =
      `(CASE WHEN c.name ILIKE ${p}
                  OR (${digitos} <> '' AND c.phone_number LIKE '%' || ${digitos} || '%')
             THEN 0 ELSE 1 END), t.last_message_at DESC`;
  }

  if (tipo === 'privado') condicoes.push('c.is_group = false');
  else if (tipo === 'grupo') condicoes.push('c.is_group = true');

  if (naoLidas) condicoes.push('t.unread_count > 0');

  // Arquivada some da lista normal e so aparece na aba propria - como no
  // WhatsApp. Nao e o mesmo que encerrada.
  //
  // 'todas' nao filtra nada: e o que faz a aba Historico mostrar mesmo TUDO,
  // encerradas e arquivadas incluidas. Sem isso, arquivar escondia a conversa
  // ate do historico - e a garantia e que nada desaparece de vista.
  if (arquivadas === 'sim') condicoes.push('t.archived_at IS NOT NULL');
  else if (arquivadas === 'nao') condicoes.push('t.archived_at IS NULL');

  // Encerradas ficam de fora por omissao, mas NUNCA sao apagadas: a aba
  // Histórico passa incluirFechadas e traz tudo.
  if (!incluirFechadas && !status) condicoes.push(`t.status <> 'CLOSED'`);

  if (status) {
    params.push(status);
    condicoes.push(`t.status = $${params.length}`);
  }

  if (assigned === 'me' && userId) {
    params.push(userId);
    condicoes.push(`t.assigned_user_id = $${params.length}`);
  } else if (assigned === 'none') {
    condicoes.push('t.assigned_user_id IS NULL');
  }

  params.push(limite);

  return many(
    `${SELECT_TICKET}
     ${condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : ''}
     ORDER BY ${ordenacao}
     LIMIT $${params.length}`,
    params
  );
}

/**
 * Chamado a cada mensagem - sobe o ticket na lista e conta o nao lido.
 * Mensagem do cliente tambem DESARQUIVA, como no WhatsApp: arquivar quer
 * dizer "ja tratei", e falar de novo desfaz isso.
 *
 * Pelo mesmo motivo, o cliente falar de novo desfaz o "respondida por fora":
 * aquela resposta tratava do que tinha sido perguntado ate ali. A conversa
 * volta a fila - sem isto ficava IN_PROGRESS sem dono nenhum, fora da aba
 * Fila, e ninguem a via para atender.
 */
function tocar(ticketId, { incrementarNaoLidas = false, incrementarMencoes = false }, executor) {
  return executor.one(
    `UPDATE tickets
        SET last_message_at = now(),
            unread_count = CASE WHEN $2 THEN unread_count + 1 ELSE unread_count END,
            -- So em grupo, e so quando a mensagem mencionou o MENTION_TARGETS
            -- configurado (ver waha/mentions.js) - nunca em conversa 1:1.
            unread_mentions = CASE WHEN $3 THEN unread_mentions + 1 ELSE unread_mentions END,
            archived_at  = CASE WHEN $2 THEN NULL ELSE archived_at END,
            status = CASE WHEN $2 AND assigned_user_id IS NULL
                           AND answered_externally_at IS NOT NULL
                          THEN 'PENDING'::ticket_status ELSE status END,
            answered_externally_at = CASE WHEN $2 THEN NULL
                                          ELSE answered_externally_at END
      WHERE id = $1
      RETURNING *`,
    [ticketId, incrementarNaoLidas, incrementarMencoes]
  );
}

/**
 * Alguem respondeu este cliente POR FORA do Hub (telemovel, WhatsApp Web) sem
 * ter assumido a conversa.
 *
 * O atendimento aconteceu, entao a conversa sai da fila - deixa-la em PENDING
 * punha outro atendente a responder o que ja tinha sido respondido. Mas o
 * `assigned_user_id` continua vazio de proposito: nao ha utilizador do painel
 * por tras daquela resposta, e inventar um seria mentir sobre quem atendeu. E
 * a marca `answered_externally_at` que a interface usa para dizer "atendida,
 * mas sem ninguem ter assumido".
 *
 * Nao mexe em conversa que ja tem dono nem em conversa encerrada.
 */
function marcarAtendidaPorFora(ticketId, executor = { one }) {
  return executor.one(
    `UPDATE tickets
        SET status = 'IN_PROGRESS',
            answered_externally_at = now(),
            -- Quem respondeu leu o que o cliente tinha escrito; manter o
            -- contador aceso marcaria como por ler o que ja foi tratado.
            unread_count = 0,
            unread_mentions = 0
      WHERE id = $1
        AND status <> 'CLOSED'
        AND assigned_user_id IS NULL
      RETURNING *`,
    [ticketId]
  );
}

/**
 * Atribui o ticket e passa a IN_PROGRESS. Se ja tiver dono diferente, recusa -
 * dois atendentes respondendo o mesmo cliente e pior que um pedir pra assumir.
 * Quem insiste manda `forcar`, e so depois de confirmar no painel.
 */
async function assumir(ticketId, userId, { forcar = false } = {}) {
  return one(
    `UPDATE tickets
        SET assigned_user_id = $2,
            status = 'IN_PROGRESS',
            -- Passou a ter dono: o aviso de "respondida por fora" ja nao diz
            -- nada sobre o estado atual da conversa.
            answered_externally_at = NULL
      WHERE id = $1
        AND status <> 'CLOSED'
        AND ($3 OR assigned_user_id IS NULL OR assigned_user_id = $2)
      RETURNING *`,
    [ticketId, userId, forcar]
  );
}

function fechar(ticketId) {
  return one(
    `UPDATE tickets SET status = 'CLOSED', unread_count = 0, unread_mentions = 0
      WHERE id = $1 RETURNING *`,
    [ticketId]
  );
}

function marcarLido(ticketId) {
  return one(
    'UPDATE tickets SET unread_count = 0, unread_mentions = 0 WHERE id = $1 RETURNING *',
    [ticketId]
  );
}

/**
 * Arquivar tira da lista sem encerrar o atendimento. Mensagem nova do cliente
 * desarquiva sozinha (ver `tocar`) - igual ao WhatsApp.
 */
function arquivar(ticketId, arquivar) {
  return one(
    `UPDATE tickets SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END
      WHERE id = $1 RETURNING *`,
    [ticketId, arquivar]
  );
}

/** Silenciada continua na lista, mas nao dispara notificacao. */
function silenciar(ticketId, silenciar) {
  return one('UPDATE tickets SET muted = $2 WHERE id = $1 RETURNING *', [ticketId, silenciar]);
}

/** Fixada sobe ao topo da lista, acima de tudo - ver ORDER BY do SELECT. */
function fixar(ticketId, fixar) {
  return one(
    `UPDATE tickets SET pinned_at = CASE WHEN $2 THEN now() ELSE NULL END
      WHERE id = $1 RETURNING *`,
    [ticketId, fixar]
  );
}

/**
 * Marcar como nao lida: poe 1 se estava zerada, para a conversa voltar a
 * chamar atencao. Se ja havia nao lidas, deixa a contagem como esta.
 */
function marcarNaoLido(ticketId) {
  return one(
    `UPDATE tickets SET unread_count = GREATEST(unread_count, 1) WHERE id = $1 RETURNING *`,
    [ticketId]
  );
}

/** Reabre uma conversa encerrada, mantendo todo o historico. */
function reabrir(ticketId) {
  return one(
    `UPDATE tickets SET status = 'IN_PROGRESS', archived_at = NULL
      WHERE id = $1 AND status = 'CLOSED' RETURNING *`,
    [ticketId]
  );
}

/**
 * Contadores das abas. Espelham exatamente o que cada aba lista - por isso
 * 'pendentes' e 'meus' contam so conversa privada, e grupo tem o seu proprio.
 */
async function contadores(userId) {
  return one(
    `SELECT
       -- Grupos entram nas contas gerais: a lista agora e unica, como no
       -- WhatsApp Web, entao separar aqui daria numeros que nao batem com
       -- o que a aba mostra.
       COUNT(*) FILTER (WHERE t.status = 'PENDING' AND t.archived_at IS NULL)::int AS pendentes,
       COUNT(*) FILTER (WHERE t.status = 'IN_PROGRESS')::int                     AS em_andamento,
       COUNT(*) FILTER (WHERE t.status <> 'CLOSED' AND t.archived_at IS NULL
                          AND t.assigned_user_id = $1)::int                      AS meus,
       COUNT(*) FILTER (WHERE c.is_group AND t.status <> 'CLOSED'
                          AND t.archived_at IS NULL)::int                        AS grupos,
       COUNT(*) FILTER (WHERE t.archived_at IS NOT NULL)::int                    AS arquivadas,
       COUNT(*) FILTER (WHERE t.unread_count > 0 AND t.archived_at IS NULL)::int AS conversas_nao_lidas,
       COALESCE(SUM(t.unread_count) FILTER (WHERE t.status <> 'CLOSED'), 0)::int AS nao_lidas
     FROM tickets t
     JOIN contacts c ON c.id = t.contact_id`,
    [userId]
  );
}

module.exports = {
  abrirOuRecuperar,
  abrirPara,
  buscarPorId,
  listar,
  tocar,
  assumir,
  marcarAtendidaPorFora,
  fechar,
  reabrir,
  arquivar,
  silenciar,
  fixar,
  marcarLido,
  marcarNaoLido,
  contadores,
};
