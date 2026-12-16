require('dotenv').config();

function obrigatorio(nome) {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(`Variavel de ambiente ${nome} nao definida. Veja o .env.example.`);
  }
  return valor;
}

const config = {
  port: Number(process.env.PORT ?? 4000),
  ambiente: process.env.NODE_ENV ?? 'production',

  databaseUrl: obrigatorio('DATABASE_URL'),

  jwt: {
    secret: obrigatorio('JWT_SECRET'),
    ttlHours: Number(process.env.JWT_TTL_HOURS ?? 12),
  },

  // Lista fixa de origens. Vazia = so chrome-extension:// e aceito (ver cors.js).
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),

  waha: {
    baseUrl: process.env.WAHA_URL ?? 'http://host.docker.internal:3000',
    apiKey: process.env.WAHA_API_KEY ?? '',
    session: process.env.WAHA_SESSION ?? 'default',
  },

  webhookSecret: obrigatorio('WEBHOOK_SECRET'),

  // Numeros/LIDs a observar para o aviso de "mencionaram voce" num grupo (ver
  // waha/mentions.js e a rota de webhook). Vazio = recurso desligado, grupo
  // nunca notifica - e o comportamento de sempre. Costuma ser o mesmo numero
  // de TICKET_MENTION_NUMBER da automacao da raiz, que e o mesmo WhatsApp.
  mentionTargets: (process.env.MENTION_TARGETS ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean),

  // Prefixa a mensagem com o nome de quem respondeu, para o cliente saber
  // com quem esta a falar. Varios atendentes dividem o mesmo numero - sem
  // isto, do lado de la e sempre "a empresa", e trocar de atendente a meio
  // da conversa fica invisivel.
  assinarMensagens: process.env.ASSINAR_MENSAGENS !== 'false',

  // Semeado no boot so se a tabela users estiver vazia.
  admin: {
    nome: process.env.ADMIN_NAME ?? 'Administrador',
    email: process.env.ADMIN_EMAIL ?? '',
    senha: process.env.ADMIN_PASSWORD ?? '',
  },

  /**
   * Vigia de disco do Sentinela (o painel de monitoramento).
   *
   * Fica DESLIGADO sem `SENTINELA_URL` - e um extra, nao pode impedir o
   * atendimento de subir.
   */
  sentinela: {
    url: (process.env.SENTINELA_URL ?? '').replace(/\/$/, ''),
    anonKey: process.env.SENTINELA_ANON_KEY ?? '',
    email: process.env.SENTINELA_EMAIL ?? '',
    senha: process.env.SENTINELA_PASSWORD ?? '',
    // Grupo do WhatsApp que recebe o aviso.
    grupo: process.env.SENTINELA_GRUPO_ALERTA ?? '',
    // Mesmo limiar da regra que ja esta cadastrada no Sentinela.
    limitePct: Number(process.env.SENTINELA_DISCO_PCT ?? 10),
    // Volumes minusculos (EFI, recuperacao) vivem sempre perto do limite e
    // nao significam nada - abaixo disto nao se avisa ninguem.
    minimoGb: Number(process.env.SENTINELA_DISCO_MIN_GB ?? 10),
    // UM relatorio por dia, a esta hora (0-23, hora de Brasilia). Disparar
    // no momento em que o disco enche daria aviso as 3h da manha, quando
    // ninguem le - e ninguem limpa disco de madrugada.
    horaRelatorio: Number(process.env.SENTINELA_HORA_RELATORIO ?? 8),
    fuso: process.env.SENTINELA_FUSO ?? 'America/Sao_Paulo',
    // De quanto em quanto tempo se verifica SE ja e a hora. Nao e a
    // frequencia do aviso - esse e um por dia.
    intervaloMinutos: Number(process.env.SENTINELA_INTERVALO_MIN ?? 15),
  },

  mediaDir: process.env.MEDIA_DIR ?? '/app/media',

  // Endereco por onde o CONTAINER DO WAHA alcanca os ficheiros desta API.
  // Nao e o endereco que o navegador usa: quem baixa a midia pra enviar e o
  // WAHA, de dentro do Docker, entao "localhost" aqui apontaria pra ele mesmo.
  mediaBaseUrl: process.env.MEDIA_BASE_URL ?? 'http://host.docker.internal:4000/media',
};

module.exports = config;
