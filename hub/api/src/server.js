const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const config = require('./config');
const { waitForDb, pool } = require('./db/pool');
const { bootstrap } = require('./db/bootstrap');
const { corsMiddleware } = require('./middleware/cors');
const realtime = require('./realtime/io');
const waha = require('./waha/client');

const app = express();

app.set('trust proxy', true);
app.use(corsMiddleware);
app.use(express.json({ limit: '2mb' }));

// Ficheiros anexados. Sem auth de proposito: quem os busca e o container do
// WAHA, que nao tem JWT. Os nomes sao UUID aleatorios e a pasta so e
// alcancavel de dentro da maquina - o acesso e por nome impossivel de adivinhar.
app.use('/media', express.static(config.mediaDir, { index: false, dotfiles: 'deny' }));

app.use('/webhooks', require('./routes/webhook'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/contacts', require('./routes/contacts'));
app.use('/api/tickets', require('./routes/tickets'));
app.use('/api/events', require('./routes/events'));
app.use('/api/disco', require('./routes/disco'));
app.use('/api/certificados', require('./routes/certificates'));
app.use('/api/media', require('./routes/media'));

app.get('/health', async (_req, res) => {
  const [db, sessao] = await Promise.all([
    pool.query('SELECT 1').then(() => 'ok', (err) => `erro: ${err.message}`),
    waha.getSessionStatus().then((s) => s.status, (err) => `erro: ${err.message}`),
  ]);
  const saudavel = db === 'ok' && sessao === 'WORKING';
  res.status(saudavel ? 200 : 503).json({ status: saudavel ? 'ok' : 'degradado', db, waha: sessao });
});

/**
 * A mesma interface da extensao, servida como pagina web.
 *
 * Vem DEPOIS de todas as rotas da API, senao o index.html engoliria /api.
 * A pasta e o `dist` do Vite montado pelo compose - basta `npm run build`
 * na extensao e recarregar o navegador, sem reconstruir a imagem.
 */
const WEB_DIR = process.env.WEB_DIR ?? '/app/web';

if (fs.existsSync(path.join(WEB_DIR, 'index.html'))) {
  app.use(express.static(WEB_DIR, { index: false }));

  // 404 em JSON so para quem pediu a API; o resto cai no index.html.
  app.use((req, res, next) => {
    if (/^\/(api|webhooks|media|health)\b/.test(req.path)) return next();
    res.sendFile(path.join(WEB_DIR, 'index.html'));
  });

  console.log(`Interface web servida de ${WEB_DIR}`);
} else {
  console.warn(`[web] ${WEB_DIR} sem index.html - so a API esta disponivel. ` +
    'Corra `npm run build` em extension/.');
}

app.use((_req, res) => res.status(404).json({ error: 'rota nao encontrada' }));

// Tratador final: o detalhe vai pro log, o cliente recebe so a mensagem. Sem
// isto um erro de SQL devolveria a query inteira na resposta HTTP.
app.use((err, _req, res, _next) => {
  console.error('[erro]', err.stack ?? err.message);
  res.status(err.status ?? 500).json({ error: 'erro interno' });
});

const server = http.createServer(app);
realtime.init(server);

/**
 * Fotos de perfil. Corre em segundo plano, por lotes, para sempre: cada
 * passagem apanha quem chegou de novo e refaz as que envelheceram. Nunca
 * bloqueia o arranque - a interface mostra as iniciais ate a foto chegar.
 */
const INTERVALO_AVATARES_MS = 30 * 60 * 1000;

function manterAvatares() {
  const avatarService = require('./services/avatarService');
  avatarService.sincronizarEmSegundoPlano();
  setInterval(() => avatarService.sincronizarEmSegundoPlano(), INTERVALO_AVATARES_MS).unref();
}

async function iniciar() {
  await waitForDb();
  await bootstrap();

  server.listen(config.port, () => {
    console.log(`Hub de Atendimento escutando na porta ${config.port}`);
    console.log(`WAHA em ${config.waha.baseUrl} (sessao "${config.waha.session}")`);
    manterAvatares();
    require('./services/discoAlertaService').iniciar();
  });
}

iniciar().catch((err) => {
  console.error('[boot:falhou]', err.message);
  process.exit(1);
});

// Encerra sem cortar pedido no meio nem deixar conexao de banco pendurada.
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.on(sinal, () => {
    console.log(`[${sinal}] encerrando...`);
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10000).unref();
  });
}
