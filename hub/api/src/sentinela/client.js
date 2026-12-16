const axios = require('axios');
const config = require('../config');

/**
 * Leitura do Sentinela (o painel de monitoramento das maquinas das lojas).
 *
 * E outro projeto Supabase, com RLS ligado - por isso ha login. A `anonKey`
 * sozinha nao ve linha nenhuma; o token de sessao e que da acesso.
 *
 * SO LEITURA. Nada aqui escreve no Sentinela: o alerta e nosso, o dado e
 * deles, e misturar as duas coisas daria um sistema a mexer no banco do outro
 * sem ninguem a perceber.
 */

let sessao = null; // { token, expiraEm }

async function token() {
  // 60s de folga: um token que expira no meio do pedido devolve 401 e perde a
  // ronda inteira por causa de um segundo.
  if (sessao && sessao.expiraEm > Date.now() + 60_000) return sessao.token;

  const { data } = await axios.post(
    `${config.sentinela.url}/auth/v1/token?grant_type=password`,
    { email: config.sentinela.email, password: config.sentinela.senha },
    { headers: { apikey: config.sentinela.anonKey }, timeout: 20000 }
  );
  if (!data?.access_token) throw new Error('Sentinela recusou as credenciais');

  sessao = {
    token: data.access_token,
    expiraEm: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return sessao.token;
}

async function buscar(caminho) {
  const { data } = await axios.get(`${config.sentinela.url}/rest/v1/${caminho}`, {
    headers: { apikey: config.sentinela.anonKey, Authorization: `Bearer ${await token()}` },
    timeout: 30000,
  });
  return Array.isArray(data) ? data : [];
}

/**
 * A leitura MAIS RECENTE de cada par maquina+unidade.
 *
 * O Postgres faria isto num DISTINCT ON, mas o PostgREST nao o expoe: vem um
 * lote recente ordenado por tempo e o primeiro de cada par e o atual. O lote
 * e generoso de proposito - sao varias maquinas, cada uma com varios discos,
 * e cortar curto deixaria maquinas de fora em silencio.
 */
async function discosAtuais({ amostras = 600 } = {}) {
  const linhas = await buscar(
    'metrics_disks?select=machine_id,time,drive,volume_label,total_gb,free_gb,free_pct' +
      `&order=time.desc&limit=${amostras}`
  );

  const atual = new Map();
  for (const l of linhas) {
    const chave = `${l.machine_id}|${l.drive}`;
    if (!atual.has(chave)) atual.set(chave, l);
  }
  return [...atual.values()];
}

/**
 * Id da maquina -> como ela se chama no aviso.
 *
 * O hostname NAO identifica a maquina: "SRV-COLIBRI" e o nome de quatro
 * servidores, em quatro lojas diferentes (NAZO-ASA-SUL, SERVIDOR-RESPONSA,
 * CAMINITO-ASA-SUL e CAMINITO-ASA-NORTE), e "SRV-CAMINITO" e o de dois. Um
 * aviso dizendo so "SRV-COLIBRI com 8 GB livres" manda o tecnico adivinhar em
 * qual das quatro lojas mexer.
 *
 * Por isso vem tambem o `site` (a loja) e o `label` (o apelido da maquina
 * dentro dela). As 38 maquinas tem `site_id` preenchido, entao o `sites` por
 * omissao nunca e usado na pratica - esta la por seguranca, nao por habito.
 */
async function nomesDasMaquinas() {
  const [maquinas, sites] = await Promise.all([
    buscar('machines?select=id,hostname,label,site_id&limit=500'),
    buscar('sites?select=id,name,code&limit=500'),
  ]);

  const porSite = new Map(sites.map((s) => [s.id, s.name || s.code]));
  return new Map(
    maquinas.map((m) => [
      m.id,
      {
        hostname: m.hostname,
        label: m.label || null,
        site: porSite.get(m.site_id) || null,
      },
    ])
  );
}

module.exports = { discosAtuais, nomesDasMaquinas };
