const { one, query } = require('../db/pool');

/**
 * Reacoes a mensagens.
 *
 * Emoji vazio significa "retirei a reacao" - e assim que o WhatsApp a
 * comunica, e e assim que a tratamos: apaga a linha em vez de guardar um
 * emoji em branco.
 */
async function definir({ messageId, authorId, authorName, emoji, fromMe = false }) {
  if (!emoji) {
    await query('DELETE FROM message_reactions WHERE message_id = $1 AND author_id = $2', [
      messageId,
      authorId,
    ]);
    return null;
  }

  return one(
    `INSERT INTO message_reactions (message_id, author_id, author_name, emoji, from_me)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (message_id, author_id) DO UPDATE
       SET emoji = EXCLUDED.emoji, created_at = now()
     RETURNING *`,
    [messageId, authorId, authorName ?? null, emoji, fromMe]
  );
}

/** Acha a mensagem pelo id do WhatsApp - o webhook so traz esse. */
function porWahaId(wahaMessageId) {
  return one(
    `SELECT id, ticket_id FROM messages
      WHERE waha_message_id = $1 OR waha_message_id LIKE '%' || $1 || '%'
      LIMIT 1`,
    [wahaMessageId]
  );
}

module.exports = { definir, porWahaId };
