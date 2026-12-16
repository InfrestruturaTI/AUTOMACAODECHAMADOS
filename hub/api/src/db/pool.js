const { Pool } = require('pg');
const config = require('../config');

const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });

pool.on('error', (err) => {
  // Conexao ociosa derrubada pelo servidor nao e fatal - o pool abre outra.
  console.error('[db:conexao-ociosa]', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

/** Primeira linha ou null - encurta o `.rows[0] ?? null` espalhado. */
async function one(text, params) {
  const { rows } = await pool.query(text, params);
  return rows[0] ?? null;
}

async function many(text, params) {
  const { rows } = await pool.query(text, params);
  return rows;
}

/**
 * Da a um client de transacao a mesma interface do modulo (`one`/`many`), pra
 * os servicos funcionarem dentro e fora de transacao sem mudar de chamada.
 */
function comoExecutor(client) {
  return {
    one: async (text, params) => (await client.query(text, params)).rows[0] ?? null,
    many: async (text, params) => (await client.query(text, params)).rows,
  };
}

/**
 * Roda um bloco dentro de uma transacao. Usado onde gravar pela metade seria
 * pior que falhar: criar contacto + ticket + mensagem de uma mensagem que
 * chegou, por exemplo.
 */
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(comoExecutor(client));
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * O compose ja espera o healthcheck do Postgres, mas o container pode reiniciar
 * sozinho depois disso - a API tenta por ~30s antes de desistir do boot.
 */
async function waitForDb({ tentativas = 15, intervaloMs = 2000 } = {}) {
  for (let i = 1; i <= tentativas; i += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (i === tentativas) throw err;
      console.log(`[db:aguardando] tentativa ${i}/${tentativas} - ${err.message}`);
      await new Promise((r) => setTimeout(r, intervaloMs));
    }
  }
}

module.exports = { pool, query, one, many, transaction, waitForDb };
