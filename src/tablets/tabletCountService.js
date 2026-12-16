const { listChats, fetchMessages, sendText } = require('../waha/wahaClient');
const { getSessionHealth } = require('../waha/sessionWatchdog');
const { selecionarGrupos } = require('../waha/selecionarGrupos');
const { STORES, storesForGroup, resolveStore } = require('./storeAliases');
const { parseTabletCount } = require('./parseTabletCount');

// Onde a contagem cai na pratica. O lembrete vai pros grupos de caixa e
// operacional (e onde esta quem conta os tablets), mas o time tambem responde
// no grupo de suporte - varrer os tres evita perder contagem por causa do grupo
// que a loja escolheu responder.
const GRUPOS_DE_LOJA = /\b(CAIXA|CAIXAS|OPERACIONAL|SUPORTE|QUADRO|TI)\b/i;

// Grupos que tem nome de loja mas nao sao operacao: evento, financeiro e o
// grupo de teste da automacao nao contam tablets.
const GRUPOS_FORA = /\b(EVENTOS?|FINANCEIRO|PREVEN[CÇ]AO|GER[EÊ]NCIA|LAN[CÇ]AMENTOS|CARD[AÁ]PIOS|AUDITORIA|TESTE|AIIN)\b/i;

// Medido: com 5 em paralelo a varredura completa nao perde nenhum grupo. Com
// 12 fica ~20% mais rapida no papel, mas os 8 grupos mais movimentados estouram
// os 60s de timeout - e grupo nao lido e contagem perdida, que e justamente o
// que este botao existe pra evitar.
const TENTATIVAS_POR_GRUPO = 2;

/**
 * Quantas mensagens ler por grupo.
 *
 * 150 nao e chute: subir pra 360 foi medido e saiu PIOR em tudo - a varredura
 * de 3 dias foi de 112s pra 417s e o WAHA passou a devolver 422 em 6 grupos,
 * inclusive no "CP/NZ AC - CAIXA", que era justamente onde estavam duas das
 * contagens. Ler mais fundo custa mais do que rende.
 *
 * O risco que sobra - grupo tao movimentado que 150 mensagens nao cobrem a
 * janela - nao fica escondido: quem bate no teto entra em `truncados` e aparece
 * no painel. Contagem faltando com aviso e recuperavel; sem aviso, nao.
 */
const MSGS_POR_GRUPO = 150;
const CONCORRENCIA = 5;
const DIAS_PADRAO = 1;
const MAX_DIAS = 3;
const DELAY_ENTRE_ENVIOS_MS = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Lembrete padrao. O painel manda o texto no corpo da requisicao - este e so o
 * ponto de partida que aparece no campo, editavel antes de disparar.
 *
 * O formato pedido aqui e o que a extracao sabe ler. Mudar "Nome da Loja:
 * Quantidade" para outra coisa nao quebra a extracao (ela reconhece varias
 * grafias), mas e o formato que da 100% de acerto.
 */
const LEMBRETE_PADRAO =
  '📲 *Contagem de tablets*\n\n' +
  'Por favor, respondam esta mensagem com a contagem de tablets da unidade.\n\n' +
  '📝 Formato:\n' +
  'Nome da Loja: Quantidade\n' +
  'Exemplo: NZ AS: 22\n\n' +
  'Contamos com todos para manter o controle atualizado!\n' +
  'TI & Infra | Cajupar';

let cacheGrupos = null;
let cacheGruposAt = 0;
const CACHE_GRUPOS_MS = 10 * 60 * 1000;

/**
 * Grupos que participam da contagem, com as lojas de cada um.
 *
 * Vem da lista de conversas do WhatsApp, e nao do storeMapping: o storeMapping
 * so conhece os grupos "SUPORTE E TI", e a contagem chega nos de caixa e
 * operacional, que nao estao la.
 */
async function listarGruposDeLoja({ force = false } = {}) {
  if (!force && cacheGrupos && Date.now() - cacheGruposAt < CACHE_GRUPOS_MS) {
    return cacheGrupos;
  }

  const chats = await listChats();
  const grupos = chats
    .filter((c) => c.id.endsWith('@g.us'))
    .filter((c) => GRUPOS_DE_LOJA.test(c.name) && !GRUPOS_FORA.test(c.name))
    .map((c) => ({ id: c.id, name: c.name, lojas: storesForGroup(c.id, c.name) }))
    .filter((g) => g.lojas.length > 0);

  cacheGrupos = grupos;
  cacheGruposAt = Date.now();
  return grupos;
}

/**
 * Onde o lembrete e MAIS bem recebido, por ordem. A contagem hoje chega nos
 * grupos de caixa (e quem tem os tablets na mao), depois nos operacionais.
 */
const PRIORIDADE = [/CAIXA/i, /QUADRO/i, /OPERACIONAL/i, /SUPORTE/i];

function prioridadeDe(nome) {
  const i = PRIORIDADE.findIndex((re) => re.test(nome));
  return i === -1 ? PRIORIDADE.length : i;
}

/**
 * Grupos que recebem o lembrete: UM por loja, nao todos os 67.
 *
 * Cada loja tem 3 ou 4 grupos (caixa, operacional, suporte) e as mesmas pessoas
 * estao em todos. Mandar em todos seria a mesma cobranca repetida 4 vezes pra
 * mesma equipe - e 67 mensagens seguidas e exatamente o padrao que faz o
 * WhatsApp derrubar o numero.
 *
 * A leitura continua varrendo todos os grupos: cobrar em um lugar so nao
 * impede a loja de responder noutro, e perder a resposta seria pior.
 */
function gruposParaLembrete(grupos) {
  const ordenados = [...grupos].sort(
    (a, b) => prioridadeDe(a.name) - prioridadeDe(b.name) || b.lojas.length - a.lojas.length
  );

  const cobertas = new Set();
  const escolhidos = [];

  for (const grupo of ordenados) {
    const novas = grupo.lojas.filter((l) => !cobertas.has(l.name));
    if (novas.length === 0) continue;
    novas.forEach((l) => cobertas.add(l.name));
    escolhidos.push(grupo);
  }

  return escolhidos;
}

/** Horario de Brasilia (UTC-3) - o turno depende dele, nao do fuso do servidor. */
function emBrasilia(epochSegundos) {
  return new Date((epochSegundos - 3 * 3600) * 1000);
}

/**
 * Almoco ou jantar. O lembrete pede contagem as 11h e as 17h, entao o corte e
 * as 15h: o que chega depois e a contagem do jantar.
 */
function turnoDe(epochSegundos) {
  return emBrasilia(epochSegundos).getUTCHours() < 15 ? 'almoco' : 'jantar';
}

function registroDaMensagem(msg, grupo) {
  const texto = msg.body ?? '';
  const contagem = parseTabletCount(texto);
  if (!contagem) return null;

  // O texto manda mais que o grupo: em "CP/NZ AC" chegam as duas contagens e so
  // o "CP"/"NZ" escrito na mensagem separa uma da outra.
  const alvo = resolveStore(contagem.textoLoja ?? texto, grupo.lojas);
  if (!alvo) return null;

  return {
    loja: alvo.store.name,
    sigla: alvo.store.sigla,
    quantidade: contagem.quantidade,
    observacao: contagem.observacao,
    confianca: contagem.confianca,
    via: alvo.via,
    quando: new Date(msg.timestamp * 1000).toISOString(),
    timestamp: msg.timestamp,
    turno: turnoDe(msg.timestamp),
    grupo: grupo.name,
    grupoId: grupo.id,
    autor: msg._data?.notifyName ?? msg.author ?? msg.from ?? null,
    trecho: contagem.trecho,
  };
}

async function varrerGrupo(grupo, desde) {
  const mensagens = await fetchMessages(grupo.id, { limit: MSGS_POR_GRUPO, desde });

  const registros = mensagens
    // Mensagem do proprio bot nunca e contagem - e o lembrete, que traz
    // "Exemplo: NZ AS: 22" dentro. Sem este filtro, toda loja que nao
    // respondeu apareceria com os 22 tablets do exemplo.
    .filter((m) => !m.fromMe)
    .map((m) => registroDaMensagem(m, grupo))
    .filter(Boolean);

  // Bateu no teto: o grupo pode ter mensagem mais antiga dentro da janela que
  // nao foi lida. Nao da pra saber se tinha contagem la - por isso avisa.
  return { registros, truncado: mensagens.length >= MSGS_POR_GRUPO };
}

/**
 * Le a contagem do dia direto das mensagens dos grupos.
 *
 * Nao inventa e nao soma: por loja fica valendo a contagem mais recente da
 * janela. Loja que nao respondeu sai em `semContagem` - e o dado mais util do
 * relatorio, porque e nele que se cobra.
 */
async function extrairContagem({ dias = DIAS_PADRAO } = {}) {
  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - nao da pra ler as mensagens dos grupos. Reconecte a sessao primeiro.');
  }

  // Teto de 3 dias: medido, 7 dias leva 7 minutos e os grupos de suporte
  // estouram o timeout. A contagem e diaria - janela maior que isso e busca de
  // historico, e pra isso o certo e olhar o grupo.
  const janelaDias = Math.min(Math.max(Number(dias) || DIAS_PADRAO, 1), MAX_DIAS);
  const desde = Math.floor(Date.now() / 1000) - janelaDias * 86400;

  const grupos = await listarGruposDeLoja();
  const registros = [];
  const falhas = [];
  const truncados = [];

  const fila = [...grupos];
  const worker = async () => {
    while (fila.length) {
      const grupo = fila.shift();
      let ultimoErro = null;

      // Uma segunda tentativa resolve o timeout ocasional do grupo mais
      // movimentado - e sai muito mais barato que o grupo ficar de fora.
      for (let tentativa = 1; tentativa <= TENTATIVAS_POR_GRUPO; tentativa += 1) {
        try {
          const lido = await varrerGrupo(grupo, desde);
          registros.push(...lido.registros);
          if (lido.truncado) truncados.push(grupo.name);
          ultimoErro = null;
          break;
        } catch (err) {
          ultimoErro = err.response?.data?.message ?? err.message;
          // Espera de verdade antes de repetir: a falha aqui e quase sempre o
          // WAHA sobrecarregado, e insistir na hora so aumenta a fila.
          if (tentativa < TENTATIVAS_POR_GRUPO) await sleep(1500);
        }
      }

      if (ultimoErro) {
        console.error(`[tablets:grupo-falhou] ${grupo.name}`, ultimoErro);
        falhas.push({ grupo: grupo.name, erro: String(ultimoErro).slice(0, 160) });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCORRENCIA }, worker));

  // Mais recente primeiro: a ultima contagem da loja e a que vale.
  registros.sort((a, b) => b.timestamp - a.timestamp);

  const porLoja = new Map();
  for (const reg of registros) {
    if (!porLoja.has(reg.loja)) porLoja.set(reg.loja, { ...reg, repeticoes: 1 });
    else porLoja.get(reg.loja).repeticoes += 1;
  }

  const lojas = STORES.map((store) => porLoja.get(store.name)).filter(Boolean);
  const semContagem = STORES.filter((s) => !porLoja.has(s.name)).map((s) => ({ loja: s.name, sigla: s.sigla }));

  return {
    geradoEm: new Date().toISOString(),
    janela: { dias: janelaDias, desde: new Date(desde * 1000).toISOString() },
    gruposVarridos: grupos.length,
    lojas,
    semContagem,
    total: lojas.reduce((soma, l) => soma + l.quantidade, 0),
    totalLojas: STORES.length,
    falhas,
    truncados,
  };
}

/**
 * Manda o lembrete de contagem nos grupos de loja, um por vez.
 *
 * Uma falha num grupo nao para os outros: grupo arquivado ou bot removido nao
 * pode impedir que as outras 15 lojas recebam o lembrete.
 */
async function enviarLembrete(texto, idsSelecionados = null) {
  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - a mensagem nao seria entregue. Reconecte a sessao primeiro.');
  }

  const grupos = selecionarGrupos(
    gruposParaLembrete(await listarGruposDeLoja()),
    idsSelecionados,
    'destinos do lembrete'
  );
  const resultado = { total: grupos.length, enviados: [], falhas: [] };

  for (let i = 0; i < grupos.length; i += 1) {
    const grupo = grupos[i];
    try {
      await sendText(grupo.id, texto);
      resultado.enviados.push(grupo.name);
      console.log(`[tablets:lembrete-enviado] ${grupo.name}`);
    } catch (err) {
      const erro = err.response?.data ?? err.message;
      console.error(`[tablets:lembrete-falha] ${grupo.name}`, erro);
      resultado.falhas.push({
        label: grupo.name,
        erro: typeof erro === 'string' ? erro : JSON.stringify(erro),
      });
    }

    if (i < grupos.length - 1) await sleep(DELAY_ENTRE_ENVIOS_MS);
  }

  return resultado;
}

module.exports = {
  LEMBRETE_PADRAO,
  listarGruposDeLoja,
  gruposParaLembrete,
  extrairContagem,
  enviarLembrete,
};
