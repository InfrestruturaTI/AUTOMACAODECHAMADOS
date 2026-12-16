const fs = require('fs');
const path = require('path');
const config = require('../config');

const MAX_ENTRIES = 200;
const LOG_FILE = path.join(config.dataDir, 'calls.json');
// Agrupa as gravacoes: uma mensagem no grupo pode gerar varios recordCall em
// sequencia (uma por loja/acao) e nao ha motivo pra reescrever o arquivo em
// cada um deles.
const FLUSH_DELAY_MS = 1000;

let entries = load();
let nextId = entries.reduce((max, entry) => Math.max(max, entry.id ?? 0), 0) + 1;
const subscribers = new Set();
let flushTimer = null;

function load() {
  try {
    const parsed = JSON.parse(fs.readFileSync(LOG_FILE, 'utf-8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ENTRIES);
  } catch (err) {
    // Arquivo ainda nao existe (primeiro boot) e o caso normal - qualquer outro
    // erro vale um aviso, mas nao derruba o sistema por causa do log do painel.
    if (err.code !== 'ENOENT') {
      console.error('[callLog:carga-erro]', err.message);
    }
    return [];
  }
}

/**
 * Grava via arquivo temporario + rename pra nao deixar um calls.json truncado
 * caso o processo morra no meio da escrita.
 */
function writeToDisk() {
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const tempFile = `${LOG_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(entries));
    fs.renameSync(tempFile, LOG_FILE);
  } catch (err) {
    console.error('[callLog:gravacao-erro]', err.message);
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    writeToDisk();
  }, FLUSH_DELAY_MS);
  // Nao segura o event loop no shutdown - o flush() no SIGTERM cuida do resto.
  flushTimer.unref?.();
}

/** Grava na hora o que estiver pendente (usado no shutdown). */
function flush() {
  if (!flushTimer) return;
  clearTimeout(flushTimer);
  flushTimer = null;
  writeToDisk();
}

function recordCall(data) {
  const entry = {
    id: nextId++,
    receivedAt: new Date().toISOString(),
    ...data,
  };

  entries.unshift(entry);
  if (entries.length > MAX_ENTRIES) {
    entries.length = MAX_ENTRIES;
  }

  scheduleFlush();
  broadcast('call', entry);
  return entry;
}

function listCalls(limit = 100) {
  return entries.slice(0, limit);
}

function subscribe(res) {
  subscribers.add(res);
  return () => subscribers.delete(res);
}

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of subscribers) {
    res.write(payload);
  }
}

function broadcastStatus(status) {
  broadcast('status', status);
}

module.exports = { recordCall, listCalls, subscribe, broadcastStatus, flush };
