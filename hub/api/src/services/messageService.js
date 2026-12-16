const { one, many, transaction } = require('../db/pool');
const contactService = require('./contactService');
const ticketService = require('./ticketService');

/**
 * As mensagens a mostrar na conversa, da mais antiga para a mais recente.
 *
 * O `limite` conta a partir do FIM. Isto ja esteve errado de uma maneira que
 * nao dava erro nenhum: ordenava-se ASC e cortava-se em 200, o que devolvia
 * as 200 mensagens MAIS ANTIGAS. Numa conversa com 375 mensagens, as 175
 * ultimas - as de hoje - simplesmente nao existiam no painel, e quem abria
 * caia no meio de conversa de semanas atras.
 *
 * `antesDe` pagina para tras: passa-se o `created_at` da mensagem mais antiga
 * que ja se tem e recebe-se o lote anterior.
 */
function listarDoTicket(ticketId, { limite = 200, antesDe = null } = {}) {
  /**
   * Resolve a citacao em duas camadas:
   *
   *  1. `citada` - a mensagem real, se ainda estiver no nosso historico. O
   *     casamento e por sufixo porque o id que vem na citacao e so o "stanza
   *     id" (AC45...), enquanto o que guardamos e o id completo
   *     ("false_<chat>_AC45..._<autor>").
   *  2. o instantaneo gravado no webhook, quando a citada e anterior ao
   *     nosso historico - que e o caso mais comum.
   *
   * O nome do autor citado sai de qualquer mensagem dele que tenhamos visto.
   */
  return many(
    `WITH recentes AS (
            SELECT id
              FROM messages
             WHERE ticket_id = $1
               AND ($3::timestamptz IS NULL OR created_at < $3)
             ORDER BY created_at DESC
             LIMIT $2
     )
     SELECT m.*,
            u.name AS sender_user_name,
            -- Cara de quem falou, em grupo. O autor quase nunca e contacto
            -- nosso, por isso a foto vem da tabela de avatares e nao daqui.
            ava.media_url AS author_avatar,
            reac.lista AS reactions,
            COALESCE(citada.content, m.reply_to_snippet)  AS reply_to_content,
            COALESCE(citada.sender_type, 'CLIENT')        AS reply_to_sender_type,
            COALESCE(citada.author_name, cu.name, autor_citado.author_name) AS reply_to_author
       FROM messages m
       -- O corte ja foi feito no CTE; aqui so se enfeitam as linhas
       -- escolhidas, em vez de resolver citacoes e reacoes do historico todo.
       JOIN recentes rec ON rec.id = m.id
       LEFT JOIN users u ON u.id = m.sender_user_id
       LEFT JOIN avatars ava ON ava.wa_chat_id = m.author_id
       LEFT JOIN LATERAL (
            SELECT c.content, c.sender_type, c.author_name, c.sender_user_id
              FROM messages c
             WHERE c.ticket_id = m.ticket_id
               AND m.reply_to_waha_id IS NOT NULL
               AND c.waha_message_id LIKE '%' || m.reply_to_waha_id || '%'
             LIMIT 1
       ) citada ON true
       LEFT JOIN users cu ON cu.id = citada.sender_user_id
       LEFT JOIN LATERAL (
            SELECT a.author_name
              FROM messages a
             WHERE a.author_id = m.reply_to_author_id
               AND a.author_name IS NOT NULL
             LIMIT 1
       ) autor_citado ON true
       -- Reacoes agrupadas por emoji, prontas para a bolha desenhar.
       LEFT JOIN LATERAL (
            SELECT COALESCE(
                     json_agg(json_build_object(
                       'emoji', r.emoji,
                       'total', r.total,
                       'minha', r.minha,
                       'quem', r.quem
                     ) ORDER BY r.total DESC),
                     '[]'
                   ) AS lista
              FROM (
                SELECT emoji,
                       COUNT(*)::int                          AS total,
                       bool_or(from_me)                       AS minha,
                       string_agg(COALESCE(author_name, 'alguém'), ', ') AS quem
                  FROM message_reactions
                 WHERE message_id = m.id
                 GROUP BY emoji
              ) r
       ) reac ON true
      ORDER BY m.created_at ASC`,
    [ticketId, limite, antesDe]
  );
}

/**
 * Quem ja falou nesta conversa, pelo HISTORICO INTEIRO.
 *
 * Existe por causa das mencoes. O painel tirava esta lista das mensagens
 * carregadas, e isso partia de duas maneiras: quem falou ha mais de 200
 * mensagens nao aparecia na lista do "@", e uma mencao recebida a essa pessoa
 * ficava a mostrar o numero cru em vez do nome - "nem todos ficavam com o
 * nome". Aqui a lista nao depende de quanto historico esta aberto.
 *
 * O nome vem da mensagem MAIS RECENTE de cada pessoa: quem muda o nome no
 * WhatsApp passa a aparecer pelo nome novo.
 */
function participantesDoTicket(ticketId, { limite = 300 } = {}) {
  return many(
    `SELECT id, nome, avatar
       FROM (
         SELECT DISTINCT ON (m.author_id)
                m.author_id    AS id,
                m.author_name  AS nome,
                ava.media_url  AS avatar,
                m.created_at
           FROM messages m
           LEFT JOIN avatars ava ON ava.wa_chat_id = m.author_id
          WHERE m.ticket_id = $1
            AND m.author_id   IS NOT NULL
            AND m.author_name IS NOT NULL
          ORDER BY m.author_id, m.created_at DESC
       ) q
      ORDER BY q.created_at DESC
      LIMIT $2`,
    [ticketId, limite]
  );
}

/**
 * Grava uma mensagem que CHEGOU do cliente: garante contacto, garante ticket
 * aberto e insere - tudo numa transacao, porque um contacto sem ticket ou um
 * ticket sem mensagem deixaria a caixa de entrada mostrando conversa vazia.
 *
 * Devolve null quando o WAHA reenviou um evento que ja foi gravado (retry),
 * e nesse caso quem chama nao deve notificar ninguem de novo.
 */
async function registarEntrada({
  phone,
  chatId,
  nome,
  texto,
  media,
  wahaMessageId,
  ehGrupo,
  autorId,
  autorNome,
  citacao,
  mentionedIds = [],
  mencionado = false,
}) {
  return transaction(async (tx) => {
    const contacto = await contactService.upsert({ phone, chatId, nome, ehGrupo }, tx);
    const ticket = await ticketService.abrirOuRecuperar(contacto.id, tx);

    const mensagem = await tx.one(
      `INSERT INTO messages
         (ticket_id, sender_type, content, media_url, media_mimetype, message_status,
          waha_message_id, author_id, author_name, mentioned_ids,
          reply_to_waha_id, reply_to_snippet, reply_to_author_id)
       VALUES ($1, 'CLIENT', $2, $3, $4, 'DELIVERED', $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (waha_message_id) DO NOTHING
       RETURNING *`,
      [
        ticket.id,
        texto,
        media?.url ?? null,
        media?.mimetype ?? null,
        wahaMessageId,
        autorId ?? null,
        autorNome ?? null,
        mentionedIds,
        citacao?.id ?? null,
        citacao?.texto ?? null,
        citacao?.autorId ?? null,
      ]
    );

    // Duplicado: o ON CONFLICT nao inseriu nada.
    if (!mensagem) return null;

    const ticketAtualizado = await ticketService.tocar(
      ticket.id,
      { incrementarNaoLidas: true, incrementarMencoes: mencionado },
      tx
    );

    return { contacto, ticket: ticketAtualizado, mensagem };
  });
}

/**
 * O que sai pelo Hub pode ir assinado ("*Ana*\ntexto"); o que fica gravado e
 * so o texto. Ver ASSINAR_MENSAGENS e a rota de envio.
 */
const ASSINATURA = /^\*[^*\n]{1,60}\*\n/;

/**
 * Grava uma mensagem que SAIU do nosso numero sem passar pelo Hub - alguem
 * respondeu pelo telemovel ou pelo WhatsApp Web. Sem isto o painel mostrava
 * meia conversa: as perguntas do cliente e nenhuma das respostas.
 *
 * Antes de inserir, tenta ADOTAR uma linha nossa que ainda nao tem id do
 * WhatsApp: e o eco da mensagem que acabou de sair pelo Hub, porque o mesmo
 * evento (`message.any`) traz as duas coisas. Sem essa adocao a resposta
 * apareceria duas vezes na conversa.
 *
 * Devolve `adotada: true` quando era eco - nesse caso quem chama avisa o
 * painel com "message:updated", nao com uma bolha nova. Devolve null quando o
 * WAHA reenviou um evento ja gravado.
 */
async function registarSaidaDoTelemovel({
  phone,
  chatId,
  texto,
  media,
  wahaMessageId,
  ehGrupo,
  citacao,
}) {
  return transaction(async (tx) => {
    const contacto = await contactService.upsert({ phone, chatId, nome: null, ehGrupo }, tx);
    const ticket = await ticketService.abrirOuRecuperar(contacto.id, tx);

    const adotada = await tx.one(
      `UPDATE messages
          SET waha_message_id = $2,
              -- Nunca retrocede: o ACK pode ter chegado antes deste eco.
              message_status  = CASE WHEN message_status IN ('PENDING', 'FAILED')
                                     THEN 'SENT'::message_status
                                     ELSE message_status END
        WHERE id = (
              SELECT m.id
                FROM messages m
               WHERE m.ticket_id = $1
                 AND m.sender_type = 'AGENT'
                 AND m.is_internal = false
                 AND m.waha_message_id IS NULL
                 AND m.created_at > now() - interval '5 minutes'
                 AND m.content IN ($3, $4)
                 AND (m.media_url IS NOT NULL) = $5
               ORDER BY m.created_at DESC
               LIMIT 1)
        RETURNING *`,
      [ticket.id, wahaMessageId, texto, texto.replace(ASSINATURA, ''), Boolean(media?.url)]
    );
    if (adotada) return { contacto, ticket, mensagem: adotada, adotada: true };

    const mensagem = await tx.one(
      `INSERT INTO messages
         (ticket_id, sender_type, content, media_url, media_mimetype, message_status,
          waha_message_id, from_phone,
          reply_to_waha_id, reply_to_snippet, reply_to_author_id)
       VALUES ($1, 'AGENT', $2, $3, $4, 'SENT', $5, true, $6, $7, $8)
       ON CONFLICT (waha_message_id) DO NOTHING
       RETURNING *`,
      [
        ticket.id,
        texto,
        media?.url ?? null,
        media?.mimetype ?? null,
        wahaMessageId,
        citacao?.id ?? null,
        citacao?.texto ?? null,
        citacao?.autorId ?? null,
      ]
    );

    // Duplicado: o ON CONFLICT nao inseriu nada.
    if (!mensagem) return null;

    // Sem incrementar nao lidas - a mensagem e nossa, nao ha nada por ler.
    const tocado = await ticketService.tocar(ticket.id, { incrementarNaoLidas: false }, tx);

    // O cliente FOI atendido, so que por fora do Hub. Tirar da fila evita que
    // outro atendente responda a mesma coisa daqui a dez minutos; a marca
    // guardada diz que foi atendimento sem dono, que e o que a lista mostra.
    // Devolve null quando a conversa ja tem atendente (ou esta encerrada) -
    // nesses casos nao ha nada a corrigir no estado.
    const porFora = await ticketService.marcarAtendidaPorFora(ticket.id, tx);

    return { contacto, ticket: porFora ?? tocado, mensagem, adotada: false };
  });
}

/**
 * Grava a mensagem do atendente ANTES de chamar o WAHA, com estado PENDING.
 *
 * A ordem importa: se gravassemos depois do envio e o processo caisse no meio,
 * o cliente receberia uma mensagem que nao existe no historico de ninguem.
 * Assim o pior caso e uma linha PENDING visivel, que da pra reenviar.
 */
async function registarSaida({ ticketId, userId, texto, media, replyTo = null }) {
  return transaction(async (tx) => {
    const mensagem = await tx.one(
      `INSERT INTO messages
         (ticket_id, sender_type, sender_user_id, content, media_url, media_mimetype,
          message_status, reply_to_waha_id)
       VALUES ($1, 'AGENT', $2, $3, $4, $5, 'PENDING', $6)
       RETURNING *`,
      [ticketId, userId, texto, media?.url ?? null, media?.mimetype ?? null, replyTo]
    );

    const ticket = await ticketService.tocar(ticketId, { incrementarNaoLidas: false }, tx);
    return { mensagem, ticket };
  });
}

/**
 * Nota interna. Entra no historico como mensagem do atendente marcada
 * `is_internal`, e por isso NUNCA passa pelo WAHA - nao ha envio nenhum aqui.
 */
async function registarNota({ ticketId, userId, texto }) {
  return one(
    `INSERT INTO messages
       (ticket_id, sender_type, sender_user_id, content, message_status, is_internal)
     VALUES ($1, 'AGENT', $2, $3, 'SENT', true)
     RETURNING *,
       (SELECT name FROM users WHERE id = $2) AS sender_user_name`,
    [ticketId, userId, texto]
  );
}

/**
 * Depois do WAHA aceitar: guarda o id da mensagem e marca como enviada.
 *
 * O eco desta mesma mensagem volta pelo webhook e, se chegar ANTES desta
 * confirmacao, nao ha como o reconhecer - fica gravado como linha nova. Aqui
 * apaga-se essa: a nossa e a unica que sabe QUAL atendente respondeu, e e a
 * que o painel ja esta a mostrar. O id da apagada vai no retorno para o painel
 * a tirar da tela de quem estivesse a ver a conversa.
 */
async function confirmarEnvio(messageId, wahaMessageId) {
  return transaction(async (tx) => {
    const duplicada = await tx.one(
      `DELETE FROM messages
        WHERE waha_message_id = $1 AND id <> $2
        RETURNING id`,
      [wahaMessageId, messageId]
    );

    const mensagem = await tx.one(
      `UPDATE messages
          SET waha_message_id = $2,
              -- Nunca retrocede: o ACK de entregue/lido pode vir primeiro.
              message_status  = CASE WHEN message_status IN ('PENDING', 'FAILED')
                                     THEN 'SENT'::message_status
                                     ELSE message_status END
        WHERE id = $1
        RETURNING *`,
      [messageId, wahaMessageId]
    );

    return { mensagem, duplicadaId: duplicada?.id ?? null };
  });
}

function marcarFalha(messageId) {
  return one(
    `UPDATE messages SET message_status = 'FAILED' WHERE id = $1 RETURNING *`,
    [messageId]
  );
}

/**
 * Aplica o ACK (entregue/lido) vindo do webhook.
 *
 * Nunca retrocede o estado: os ACKs do WhatsApp chegam fora de ordem com
 * frequencia, e sem esta guarda uma mensagem ja lida voltaria pra "entregue".
 */
const PESO = { PENDING: 0, FAILED: 0, SENT: 1, DELIVERED: 2, READ: 3 };

function aplicarAck(wahaMessageId, status) {
  return one(
    `UPDATE messages
        SET message_status = $2::message_status
      WHERE waha_message_id = $1
        AND $3 > CASE message_status
                   WHEN 'READ' THEN 3 WHEN 'DELIVERED' THEN 2
                   WHEN 'SENT' THEN 1 ELSE 0 END
      RETURNING *`,
    [wahaMessageId, status, PESO[status] ?? 0]
  );
}

function porId(id) {
  return one('SELECT * FROM messages WHERE id = $1', [id]);
}

/** Reacoes de uma mensagem, no mesmo formato da listagem. */
function reacoesDe(messageId) {
  return many(
    `SELECT emoji,
            COUNT(*)::int AS total,
            bool_or(from_me) AS minha,
            string_agg(COALESCE(author_name, 'alguém'), ', ') AS quem
       FROM message_reactions
      WHERE message_id = $1
      GROUP BY emoji
      ORDER BY total DESC`,
    [messageId]
  );
}

module.exports = {
  listarDoTicket,
  participantesDoTicket,
  porId,
  reacoesDe,
  registarEntrada,
  registarSaida,
  registarSaidaDoTelemovel,
  registarNota,
  confirmarEnvio,
  marcarFalha,
  aplicarAck,
};
