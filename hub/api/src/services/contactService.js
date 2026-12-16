const { one, many } = require('../db/pool');

/**
 * Cria o contacto ou atualiza o endereco de resposta.
 *
 * O nome gravado a mao tem prioridade sobre o pushName do WhatsApp: o cliente
 * pode chamar-se "Jo 💜" no perfil, e quem corrigiu pra "Joao Silva - Loja 3"
 * nao quer ver isso desfeito na proxima mensagem.
 */
function upsert({ phone, chatId, nome, ehGrupo = false }, executor = { one }) {
  return executor.one(
    `INSERT INTO contacts (phone_number, wa_chat_id, name, is_group)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (phone_number) DO UPDATE
       SET wa_chat_id = COALESCE(EXCLUDED.wa_chat_id, contacts.wa_chat_id),
           name       = COALESCE(contacts.name, EXCLUDED.name),
           is_group   = EXCLUDED.is_group
     RETURNING *`,
    [phone, chatId, nome, ehGrupo]
  );
}

/** Grupos cujo nome ainda nao foi descoberto - ver grupoService. */
function gruposSemNome() {
  return many('SELECT id, wa_chat_id FROM contacts WHERE is_group AND name IS NULL');
}

function definirNome(id, nome) {
  return one('UPDATE contacts SET name = $2 WHERE id = $1 RETURNING *', [id, nome]);
}

function buscarPorId(id) {
  return one('SELECT * FROM contacts WHERE id = $1', [id]);
}

// A foto vem junto para o resultado da busca ter a mesma cara da lista.
const SELECT_CONTACTO = `
  SELECT c.*, av.media_url AS contact_avatar
    FROM contacts c
    LEFT JOIN avatars av ON av.wa_chat_id = c.wa_chat_id
`;

function listar({ busca = '', limite = 100 } = {}) {
  const termo = busca.trim();
  if (!termo) {
    return many(`${SELECT_CONTACTO} ORDER BY c.name NULLS LAST, c.phone_number LIMIT $1`, [limite]);
  }

  // O numero fica gravado so com digitos: quem escreve "(62) 99999-9999" nunca
  // encontrava nada. A versao limpa do termo resolve isso.
  return many(
    `${SELECT_CONTACTO}
      WHERE c.name ILIKE $1
         OR c.phone_number ILIKE $1
         OR ($2 <> '' AND c.phone_number LIKE '%' || $2 || '%')
      ORDER BY c.name NULLS LAST, c.phone_number
      LIMIT $3`,
    [`%${termo}%`, termo.replace(/\D/g, ''), limite]
  );
}

/** Atualiza so os campos enviados - `undefined` mantem o valor atual. */
function atualizar(id, { name, email, tags }) {
  return one(
    `UPDATE contacts
        SET name  = COALESCE($2, name),
            email = COALESCE($3, email),
            tags  = COALESCE($4, tags)
      WHERE id = $1
      RETURNING *`,
    [id, name ?? null, email ?? null, tags ?? null]
  );
}

module.exports = { upsert, buscarPorId, listar, atualizar, gruposSemNome, definirNome };
