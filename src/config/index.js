require('dotenv').config();

const path = require('path');
const crypto = require('crypto');

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  return value;
}

const config = {
  port: Number(process.env.PORT || 8080),

  // Onde ficam state.json e calls.json. No container isso e o volume app-data,
  // por isso o padrao aponta pra raiz do projeto (= /app/data la dentro).
  dataDir: required('DATA_DIR', path.join(__dirname, '..', '..', 'data')),

  waha: {
    baseUrl: required('WAHA_BASE_URL', 'http://localhost:3000'),
    apiKey: required('WAHA_API_KEY', ''),
    session: required('WAHA_SESSION', 'default'),
    webhookSecret: required('WAHA_WEBHOOK_SECRET', ''),
    // De quanto em quanto tempo checar se a sessao do WhatsApp esta viva. E a
    // unica forma de descobrir que ela caiu: quando a sessao morre o WAHA
    // simplesmente para de mandar webhook, sem erro nenhum (ver
    // waha/sessionWatchdog).
    watchdogIntervalMs: Number(process.env.WAHA_WATCHDOG_INTERVAL_MS || 2 * 60 * 1000),
  },

  // Acesso ao painel web. Senha unica compartilhada pelo time de TI.
  dashboard: {
    password: required('DASHBOARD_PASSWORD', ''),
    sessionSecret: required('DASHBOARD_SESSION_SECRET', ''),
    sessionTtlHours: Number(process.env.DASHBOARD_SESSION_TTL_HOURS || 12),
    // Forca o atributo Secure no cookie mesmo quando o proxy nao manda
    // X-Forwarded-Proto (ver auth/session.js).
    cookieSecure: process.env.COOKIE_SECURE === 'true',
  },

  // Sistema de chamados (destino: Supabase Edge Functions)
  supabase: {
    url: required('SUPABASE_URL', ''),
    anonKey: required('SUPABASE_ANON_KEY', ''),
    authEmail: required('SUPABASE_AUTH_EMAIL', ''),
    authPassword: required('SUPABASE_AUTH_PASSWORD', ''),
    timeoutMs: Number(process.env.SUPABASE_TIMEOUT_MS || 10000),
    slaHours: Number(process.env.TICKET_SLA_HOURS || 4),
    priorityByType: {
      SUPORTE: required('TICKET_PRIORITY_SUPORTE', 'media'),
      PAUSA_MATERIAL: required('TICKET_PRIORITY_PAUSA', 'media'),
      DESPAUSA_MATERIAL: required('TICKET_PRIORITY_DESPAUSA', 'media'),
    },
  },

  groq: {
    apiKey: required('GROQ_API_KEY', ''),
    // A Groq desativa modelos sem aviso previo. Quando isso acontece TODA
    // mensagem cai no fallback por regex (1 acao por mensagem, texto cru) e a
    // automacao parece "meio quebrada" sem nenhum erro no painel - por isso
    // existe um modelo reserva e a checagem em checkGroqModel().
    model: required('GROQ_MODEL', 'openai/gpt-oss-120b'),
    fallbackModel: required('GROQ_MODEL_FALLBACK', 'openai/gpt-oss-20b'),
    timeoutMs: Number(process.env.GROQ_TIMEOUT_MS || 10000),
  },

  trigger: {
    // Numero (so digitos, com DDI) que precisa ser @mencionado na mensagem
    // do grupo para o chamado ser aberto automaticamente.
    mentionNumber: required('TICKET_MENTION_NUMBER', ''),
  },

  /**
   * Integracao com o ePed (bloqueio/desbloqueio automatico de item no
   * cardapio, ver src/eped/). So a Nazo Asa Sul por enquanto, em teste -
   * outras lojas vao ganhando uma entrada aqui conforme suas credenciais
   * chegarem. `clientId` e o UUID da loja em storeMapping.js/Supabase
   * (clients.id), nao confundir com o `clientId` da API do ePed.
   *
   * Loja sem entrada aqui = integracao desligada pra ela, silenciosamente
   * (ver src/eped/integracao.js) - nao e erro, so significa "ainda nao
   * configurado".
   */
  eped: {
    porLoja: {
      // Nazo Asa Sul
      'f7098900-a0b4-47b1-b63b-fc6d31a1d73f': {
        nomeCliente: required('EPED_NAZO_ASA_SUL_NOME_CLIENTE', ''),
        clientId: required('EPED_NAZO_ASA_SUL_CLIENT_ID', ''),
        clientSecret: required('EPED_NAZO_ASA_SUL_CLIENT_SECRET', ''),
        modulo: Number(process.env.EPED_NAZO_ASA_SUL_MODULO || 3),
      },
    },
  },

  behavior: {
    // A pausa/despausa e registrada no sistema na hora, mas a confirmacao no
    // WhatsApp espera esse tanto para dar tempo do operador pausar manualmente
    // nos apps (iFood/99Food/Tablet) antes do bot "confirmar".
    pauseReplyDelayMs: Number(process.env.PAUSE_REPLY_DELAY_MS || 5 * 60 * 1000),

    // Depois de tratar um pedido (ou de nao conseguir tratar), desarquiva a
    // conversa e deixa ela como NAO LIDA. O WhatsApp nao desarquiva sozinho e a
    // notificacao de mencao falha as vezes - sem isso, pedido de loja passa
    // batido. Desligue com SURFACE_CHATS=false.
    surfaceChats: process.env.SURFACE_CHATS !== 'false',
  },
};

const MIN_SENHA_PAINEL = 8;

/**
 * Variaveis sem as quais o sistema nao deve subir. Com o painel exposto na
 * internet, faltar DASHBOARD_PASSWORD ou WAHA_WEBHOOK_SECRET significa deixar
 * o controle da automacao aberto pra qualquer um - melhor derrubar o boot com
 * erro claro do que subir "funcionando" e desprotegido.
 */
const REQUIRED_VARS = [
  ['DASHBOARD_PASSWORD', config.dashboard.password, 'senha de acesso ao painel'],
  ['WAHA_WEBHOOK_SECRET', config.waha.webhookSecret, 'segredo do webhook do WAHA'],
  ['WAHA_API_KEY', config.waha.apiKey, 'API key do WAHA'],
  ['SUPABASE_URL', config.supabase.url, 'URL do projeto Supabase'],
  ['SUPABASE_ANON_KEY', config.supabase.anonKey, 'anon key do Supabase'],
  ['SUPABASE_AUTH_EMAIL', config.supabase.authEmail, 'e-mail da conta de servico'],
  ['SUPABASE_AUTH_PASSWORD', config.supabase.authPassword, 'senha da conta de servico'],
  ['TICKET_MENTION_NUMBER', config.trigger.mentionNumber, 'numero que precisa ser mencionado no grupo'],
];

function validateConfig() {
  const missing = REQUIRED_VARS.filter(([, value]) => !value);

  if (missing.length > 0) {
    const lines = missing.map(([name, , description]) => `  - ${name} (${description})`);
    throw new Error(
      `Configuracao incompleta. Defina no .env / nas variaveis de ambiente:\n${lines.join('\n')}\n` +
        `Use .env.example como referencia.`
    );
  }

  // Piso baixado de 12 para 8 a pedido do time, que usa a senha padrao da
  // empresa. Vale lembrar por que o piso existe: o painel roda em HTTP na rede
  // da loja e liga/desliga a automacao, entao a senha e a unica barreira - se
  // um dia der pra colocar HTTPS, o piso deveria voltar a 12.
  if (config.dashboard.password.length < MIN_SENHA_PAINEL) {
    throw new Error(`DASHBOARD_PASSWORD precisa ter pelo menos ${MIN_SENHA_PAINEL} caracteres.`);
  }

  // Sem segredo definido, gera um aleatorio: as sessoes do painel passam a cair
  // a cada restart (todos precisam logar de novo), mas isso e bem melhor do que
  // ter um fallback fixo no codigo, que permitiria forjar cookie de sessao.
  if (!config.dashboard.sessionSecret) {
    config.dashboard.sessionSecret = crypto.randomBytes(32).toString('hex');
    console.warn(
      '[config:aviso] DASHBOARD_SESSION_SECRET nao definido - gerando um temporario. ' +
        'Todo restart vai exigir login novamente. Defina no .env pra evitar isso.'
    );
  }

  if (!config.groq.apiKey) {
    console.warn(
      '[config:aviso] GROQ_API_KEY nao definido - a interpretacao por IA vai falhar ' +
        'e o sistema vai cair no fallback por regex (1 acao por mensagem).'
    );
  }
}

module.exports = config;
module.exports.validateConfig = validateConfig;
