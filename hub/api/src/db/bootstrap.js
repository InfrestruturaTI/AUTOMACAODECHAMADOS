const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { query, one } = require('./pool');

// /app/src/db -> /app/db/schema.sql (a mesma copia que o Postgres usa no
// primeiro boot; o Dockerfile a traz pra imagem).
const SCHEMA_FILE = path.join(__dirname, '..', '..', 'db', 'schema.sql');

/**
 * O schema.sql do compose so roda no PRIMEIRO boot do Postgres (regra do
 * docker-entrypoint-initdb.d). Se o volume ja existia quando a API subiu pela
 * primeira vez, as tabelas nunca seriam criadas - entao a API reaplica o
 * schema no boot. Ele e idempotente de proposito.
 */
async function aplicarSchema() {
  if (!fs.existsSync(SCHEMA_FILE)) {
    console.warn('[bootstrap] schema.sql nao encontrado na imagem - pulando');
    return;
  }
  await query(fs.readFileSync(SCHEMA_FILE, 'utf-8'));
  console.log('[bootstrap] schema aplicado');
}

/**
 * Cria o primeiro ADMIN a partir do .env. So acontece com a tabela vazia -
 * depois disso mexer em ADMIN_PASSWORD nao tem efeito nenhum, pra nao
 * ressuscitar uma senha antiga num restart.
 */
async function semearAdmin() {
  const { count } = await one('SELECT COUNT(*)::int AS count FROM users');
  if (count > 0) return;

  if (!config.admin.email || !config.admin.senha) {
    console.warn(
      '[bootstrap] nenhum utilizador existe e ADMIN_EMAIL/ADMIN_PASSWORD estao vazios - ' +
        'ninguem consegue entrar. Preencha no .env e reinicie a API.'
    );
    return;
  }

  const hash = await bcrypt.hash(config.admin.senha, 10);
  await query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'ADMIN')`,
    [config.admin.nome, config.admin.email.toLowerCase(), hash]
  );
  console.log(`[bootstrap] administrador criado: ${config.admin.email}`);
}

async function bootstrap() {
  await aplicarSchema();
  await semearAdmin();
}

module.exports = { bootstrap };
