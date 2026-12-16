/**
 * Varre o historico de mensagens e cria os eventos das OS que ja chegaram
 * antes desta funcionalidade existir.
 *
 *   docker compose exec api node src/scripts/importarOS.js
 *
 * Pode correr as vezes que forem precisas: a OS e identificada pelo numero,
 * entao reimportar atualiza o evento em vez de duplicar a agenda.
 */
const { many, pool } = require('../db/pool');
const osIngestService = require('../services/osIngestService');

async function main() {
  const mensagens = await many(
    `SELECT m.id, m.content, m.media_url, m.media_mimetype, m.ticket_id,
            COALESCE(m.author_name, c.name) AS enviado_por
       FROM messages m
       JOIN tickets t  ON t.id = m.ticket_id
       JOIN contacts c ON c.id = t.contact_id
      WHERE m.media_mimetype = 'application/pdf'
        AND m.media_url IS NOT NULL
        AND m.content ~* 'OS-[0-9]{4}-[0-9]{4}'
      ORDER BY m.created_at ASC`
  );

  console.log(`candidatos: ${mensagens.length}`);

  let novos = 0;
  let atualizados = 0;
  let ignorados = 0;

  for (const m of mensagens) {
    const r = await osIngestService.processarMensagem(m, {
      ticketId: m.ticket_id,
      enviadoPor: m.enviado_por,
    });
    if (!r) ignorados += 1;
    else if (r.novo) novos += 1;
    else atualizados += 1;
  }

  console.log(`\nnovos: ${novos} | atualizados: ${atualizados} | ignorados: ${ignorados}`);
  await pool.end();
}

main().catch((err) => {
  console.error('[importar-os:falhou]', err.message);
  process.exit(1);
});
