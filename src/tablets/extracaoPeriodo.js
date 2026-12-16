const { fetchMessages } = require('../waha/wahaClient');
const { getSessionHealth } = require('../waha/sessionWatchdog');
const { listarGruposDeLoja } = require('./tabletCountService');
const { parseTabletCount } = require('./parseTabletCount');
const { resolveStore, STORES } = require('./storeAliases');
const { montarXlsx } = require('./planilhaXlsx');

/**
 * EXTRACAO DE UM PERIODO LONGO.
 *
 * O botao "Extrair a contagem" le no maximo 3 dias, porque e feito pra fechar o
 * dia e precisa responder enquanto a pessoa olha a tela. Para um mes o custo e
 * outro: leva dezenas de minutos, entao roda como tarefa de fundo e o painel
 * pergunta de tempos em tempos como vai.
 *
 * Por que em fatias: medido, pedir 31 dias de um grupo demora ~2 minutos (o
 * WAHA varre o historico inteiro pra aplicar o filtro), e os mesmos 31 dias em
 * fatias de 3 saem em segundos cada. O custo acompanha o TAMANHO DA JANELA, nao
 * a quantidade de mensagens.
 */

const DIAS_POR_FATIA = 3;
const MSGS_POR_FATIA = 150;

/**
 * Um grupo por vez, com folga entre as leituras.
 *
 * Com 3 em paralelo a varredura satura o WAHA e o proprio bot passa a falhar:
 * o `getMyLid` estourava o timeout, voltava null, e sem LID nenhuma mencao casa
 * - o bot ignora os pedidos das lojas enquanto o relatorio e gerado. Relatorio
 * nao pode atrapalhar a operacao, entao esta extracao anda devagar de proposito.
 */
const CONCORRENCIA = 2;
const PAUSA_ENTRE_LEITURAS_MS = 500;

/**
 * So os grupos onde contagem e cobranca aparecem de fato: caixa, operacional
 * dos Fosters e o quadro da Responsa.
 *
 * Varrer os 51 grupos de loja dobrava o tempo pra ler grupos de suporte, que em
 * um mes inteiro nunca trouxeram uma contagem - o pedido e a resposta vivem nos
 * grupos de caixa. Menos grupo, menos carga no WhatsApp e barra andando.
 */
const GRUPOS_DA_CONTAGEM = /CAIXA|OPERACIONAL FB|RESPONSA - QUADRO/i;

const TENTATIVAS = 2;
const TIMEOUT_MS = 180000;
const MAX_DIAS = 62;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emBrasilia = (epoch) => new Date((epoch - 3 * 3600) * 1000);
const diaDe = (epoch) => emBrasilia(epoch).toISOString().slice(0, 10);
const turnoDe = (epoch) => (emBrasilia(epoch).getUTCHours() < 15 ? 'almoco' : 'jantar');
const br = (dia) => dia.split('-').reverse().join('/');

/**
 * Cada execucao recebe um numero proprio, e so e cancelada pelo SEU numero.
 *
 * Antes era um booleano compartilhado: comecar uma extracao nova zerava o
 * cancelamento da anterior, a antiga nao percebia que tinha sido parada e as
 * duas passavam a varrer ao mesmo tempo, escrevendo no mesmo lugar. Foi o que
 * fez uma extracao recem-iniciada aparecer como "cancelada".
 */
let execucaoAtual = 0;
let execucaoCancelada = 0;
const foiCancelada = (token) => execucaoCancelada === token;

let tarefa = {
  estado: 'parado', // parado | rodando | pronto | erro
  de: null,
  ate: null,
  progresso: { fatia: 0, totalFatias: 0, contagens: 0 },
  iniciadoEm: null,
  terminadoEm: null,
  erro: null,
  resultado: null,
};

/** A cobranca e o lembrete disparado pela TI - sempre do bot, falando de tablet. */
function ehCobranca(m) {
  const texto = m.body ?? '';
  return m.fromMe && /contagem|envio/i.test(texto) && /tablets?/i.test(texto);
}

function fatiasDe(inicio, fim) {
  const passo = DIAS_POR_FATIA * 86400;
  const out = [];
  for (let de = inicio; de < fim; de += passo) out.push({ de, ate: Math.min(de + passo - 1, fim) });
  return out;
}

async function lerFatia(grupo, fatia) {
  let ultimo = null;
  for (let t = 1; t <= TENTATIVAS; t += 1) {
    try {
      return await fetchMessages(grupo.id, {
        limit: MSGS_POR_FATIA,
        desde: fatia.de,
        ate: fatia.ate,
        timeoutMs: TIMEOUT_MS,
      });
    } catch (err) {
      ultimo = err.response?.data?.message ?? err.message;
      if (t < TENTATIVAS) await sleep(1500);
    }
  }
  throw new Error(ultimo);
}

/**
 * Cruza cobranca com contagem: para cada lembrete, a loja respondeu ate o fim
 * daquele dia?
 *
 * E o numero que o time quer ver - nao "quantas vezes contou", mas "quantas
 * vezes foi cobrada e nao respondeu". Compara so dentro do mesmo dia: cobranca
 * de ontem respondida hoje nao conta como atendida.
 */
function cruzarCobrancas(cobrancas, registros) {
  const porLojaDia = new Map();
  for (const r of registros) {
    const chave = `${r.sigla}|${r.dia}`;
    if (!porLojaDia.has(chave)) porLojaDia.set(chave, []);
    porLojaDia.get(chave).push(r.timestamp);
  }

  const linhas = [];
  for (const c of cobrancas) {
    for (const sigla of c.lojas) {
      const respostas = porLojaDia.get(`${sigla}|${c.dia}`) ?? [];
      const atendida = respostas.some((ts) => ts >= c.timestamp);
      linhas.push({
        sigla,
        dia: c.dia,
        turno: c.turno,
        quando: c.quando,
        grupo: c.grupo,
        atendida,
        trecho: c.trecho,
      });
    }
  }
  return linhas;
}

async function varrer({ de, ate, token }) {
  const inicio = Math.floor(Date.parse(`${de}T03:00:00Z`) / 1000);
  const fim = Math.floor(Date.parse(`${ate}T03:00:00Z`) / 1000);

  const grupos = (await listarGruposDeLoja()).filter((g) => GRUPOS_DA_CONTAGEM.test(g.name));
  const janelas = fatiasDe(inicio, fim);

  // O progresso conta LEITURA (grupo x fatia), nao fatia: com 26 grupos por
  // fatia, uma barra que so anda no fim da fatia fica parada por mais de meia
  // hora e parece travada - foi exatamente a queixa.
  const totalLeituras = janelas.length * grupos.length;
  let leiturasFeitas = 0;
  const marcar = (contagens) => {
    leiturasFeitas += 1;
    tarefa.progresso = {
      fatia: Math.min(janelas.length, Math.floor(leiturasFeitas / grupos.length) + 1),
      totalFatias: janelas.length,
      leituras: leiturasFeitas,
      totalLeituras,
      grupos: grupos.length,
      contagens,
      // O painel mostra "ultima leitura ha Xs". Sem isso nao da pra distinguir
      // "lento" de "travado" - e uma leitura do WAHA chega a levar minutos.
      ultimaLeituraEm: new Date().toISOString(),
    };
  };
  tarefa.progresso = { fatia: 0, totalFatias: janelas.length, leituras: 0, totalLeituras, grupos: grupos.length, contagens: 0 };

  const registros = [];
  const cobrancas = [];
  const vistos = new Set();
  const vistasCobranca = new Set();
  const falhas = [];

  for (let f = 0; f < janelas.length; f += 1) {
    const fatia = janelas[f];
    const fila = [...grupos];

    const worker = async () => {
      while (fila.length) {
        if (foiCancelada(token)) return;
        const grupo = fila.shift();
        try {
          await sleep(PAUSA_ENTRE_LEITURAS_MS);
          const mensagens = await lerFatia(grupo, fatia);

          for (const m of mensagens) {
            if (m.timestamp < inicio || m.timestamp > fim) continue;

            if (ehCobranca(m)) {
              const chave = `${grupo.id}|${m.timestamp}`;
              if (vistasCobranca.has(chave)) continue;
              vistasCobranca.add(chave);
              cobrancas.push({
                grupo: grupo.name,
                lojas: grupo.lojas.map((l) => l.sigla),
                dia: diaDe(m.timestamp),
                turno: turnoDe(m.timestamp),
                quando: new Date(m.timestamp * 1000).toISOString(),
                timestamp: m.timestamp,
                trecho: (m.body ?? '').replace(/\n+/g, ' ').slice(0, 90),
              });
              continue;
            }

            if (m.fromMe) continue;
            const contagem = parseTabletCount(m.body ?? '');
            if (!contagem) continue;
            const alvo = resolveStore(contagem.textoLoja ?? m.body ?? '', grupo.lojas);
            if (!alvo) continue;

            const chave = `${grupo.id}|${m.timestamp}|${alvo.store.sigla}`;
            if (vistos.has(chave)) continue;
            vistos.add(chave);

            registros.push({
              loja: alvo.store.name,
              sigla: alvo.store.sigla,
              quantidade: contagem.quantidade,
              observacao: contagem.observacao,
              dia: diaDe(m.timestamp),
              turno: turnoDe(m.timestamp),
              quando: new Date(m.timestamp * 1000).toISOString(),
              timestamp: m.timestamp,
              grupo: grupo.name,
              autor: m._data?.notifyName ?? m.author ?? m.from ?? null,
              trecho: contagem.trecho,
              via: alvo.via,
            });
          }
        } catch (err) {
          falhas.push({ grupo: grupo.name, fatia: `${diaDe(fatia.de)}..${diaDe(fatia.ate)}`, erro: String(err.message).slice(0, 160) });
        }
        marcar(registros.length);
      }
    };

    await Promise.all(Array.from({ length: CONCORRENCIA }, worker));
    if (foiCancelada(token)) throw new Error('Extracao cancelada.');
  }

  registros.sort((a, b) => a.timestamp - b.timestamp);
  cobrancas.sort((a, b) => a.timestamp - b.timestamp);

  return { de, ate, registros, cobrancas, cruzamento: cruzarCobrancas(cobrancas, registros), falhas };
}

/* ------------------------------- resumo ---------------------------------- */

function resumir(dados) {
  const { registros, cruzamento } = dados;
  const dias = [...new Set(registros.map((r) => r.dia))].sort();

  const lojas = STORES.map((store) => {
    const meus = registros.filter((r) => r.sigla === store.sigla);
    const cobrancas = cruzamento.filter((c) => c.sigla === store.sigla);
    const ignoradas = cobrancas.filter((c) => !c.atendida);

    return {
      loja: store.name,
      sigla: store.sigla,
      quantidade: meus.length ? meus[meus.length - 1].quantidade : null,
      diasComContagem: new Set(meus.map((r) => r.dia)).size,
      valores: [...new Set(meus.map((r) => r.quantidade))].sort((a, b) => a - b),
      ultima: meus.length ? meus[meus.length - 1].dia : null,
      cobrancas: cobrancas.length,
      ignoradas: ignoradas.length,
      datasIgnoradas: ignoradas.map((c) => `${br(c.dia)} ${c.turno}`),
    };
  }).filter((l) => l.quantidade !== null || l.cobrancas > 0);

  return {
    periodo: { de: dados.de, ate: dados.ate },
    dias: dias.length,
    totalContagens: registros.length,
    totalCobrancas: cruzamento.length,
    totalIgnoradas: cruzamento.filter((c) => !c.atendida).length,
    total: lojas.reduce((s, l) => s + (l.quantidade ?? 0), 0),
    lojas,
    falhas: dados.falhas.length,
  };
}

/* ------------------------------ planilha --------------------------------- */

function planilha() {
  if (!tarefa.resultado) throw new Error('Nenhuma extracao pronta para exportar.');

  const dados = tarefa.resultado;
  const resumo = resumir(dados);
  const siglas = resumo.lojas.map((l) => l.sigla);
  const dias = [...new Set(dados.registros.map((r) => r.dia))].sort();

  const ultimaDoDia = new Map();
  for (const r of dados.registros) ultimaDoDia.set(`${r.sigla}|${r.dia}`, r.quantidade);

  const abaResumo = [
    ['Loja', 'Sigla', 'Tablets', 'Dias com contagem', 'Cobranças', 'Ignoradas', '% atendida', 'Última contagem', 'Valores vistos'],
    ...resumo.lojas.map((l) => [
      l.loja,
      l.sigla,
      l.quantidade,
      l.diasComContagem,
      l.cobrancas,
      l.ignoradas,
      l.cobrancas ? Math.round(((l.cobrancas - l.ignoradas) / l.cobrancas) * 100) : '',
      l.ultima ? br(l.ultima) : '',
      l.valores.join(', '),
    ]),
    [],
    ['TOTAL (última contagem de cada loja)', '', resumo.total, '', resumo.totalCobrancas, resumo.totalIgnoradas, '', '', ''],
  ];

  const abaPorDia = [
    ['Data', ...siglas],
    ...dias.map((dia) => [br(dia), ...siglas.map((s) => ultimaDoDia.get(`${s}|${dia}`) ?? '')]),
  ];

  // Uma linha por cobranca ignorada: e a lista pra cobrar de novo.
  const abaIgnoradas = [
    ['Data', 'Turno', 'Sigla', 'Loja', 'Grupo onde foi cobrado'],
    ...dados.cruzamento
      .filter((c) => !c.atendida)
      .map((c) => [
        br(c.dia),
        c.turno,
        c.sigla,
        STORES.find((s) => s.sigla === c.sigla)?.name ?? c.sigla,
        c.grupo,
      ]),
  ];

  const abaCobrancas = [
    ['Data', 'Turno', 'Sigla', 'Atendida', 'Grupo', 'Mensagem da cobrança'],
    ...dados.cruzamento.map((c) => [br(c.dia), c.turno, c.sigla, c.atendida ? 'sim' : 'NÃO', c.grupo, c.trecho]),
  ];

  const abaContagens = [
    ['Data', 'Turno', 'Sigla', 'Loja', 'Tablets', 'Observação', 'Grupo', 'Quem enviou', 'Mensagem'],
    ...dados.registros.map((r) => [
      br(r.dia),
      r.turno,
      r.sigla,
      r.loja,
      r.quantidade,
      r.observacao ?? '',
      r.grupo,
      r.autor ?? '',
      r.trecho ?? '',
    ]),
  ];

  return montarXlsx([
    { nome: 'Resumo', linhas: abaResumo, larguras: [34, 10, 10, 18, 11, 11, 12, 16, 18] },
    { nome: 'Por dia', linhas: abaPorDia, larguras: [12, ...siglas.map(() => 9)] },
    { nome: 'Cobranças ignoradas', linhas: abaIgnoradas, larguras: [12, 9, 9, 28, 38] },
    { nome: 'Cobranças', linhas: abaCobrancas, larguras: [12, 9, 9, 11, 38, 46] },
    { nome: 'Contagens', linhas: abaContagens, larguras: [12, 9, 9, 28, 9, 22, 38, 20, 46] },
  ]);
}

/* -------------------------------- tarefa --------------------------------- */

function diasEntre(de, ate) {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);
}

function iniciar({ de, ate }) {
  if (tarefa.estado === 'rodando') throw new Error('Ja existe uma extracao em andamento.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(ate ?? '')) {
    throw new Error('Informe as datas no formato AAAA-MM-DD.');
  }
  const dias = diasEntre(de, ate);
  if (dias <= 0) throw new Error('A data final tem que ser depois da inicial.');
  if (dias > MAX_DIAS) throw new Error(`O periodo maximo e de ${MAX_DIAS} dias.`);
  if (!getSessionHealth().healthy) throw new Error('WhatsApp desconectado - nao da pra ler as mensagens.');

  execucaoAtual += 1;
  const token = execucaoAtual;

  tarefa = {
    token,
    estado: 'rodando',
    de,
    ate,
    progresso: { fatia: 0, totalFatias: Math.ceil(dias / DIAS_POR_FATIA), leituras: 0, totalLeituras: 0, contagens: 0 },
    iniciadoEm: new Date().toISOString(),
    terminadoEm: null,
    erro: null,
    resultado: null,
  };

  // Deliberadamente sem await: a resposta HTTP volta na hora e o painel
  // acompanha pelo GET. Uma varredura de um mes passa de 40 minutos.
  varrer({ de, ate, token })
    .then((dados) => {
      // Execucao velha que so agora terminou nao pode sobrescrever a atual.
      if (tarefa.token !== token) return;
      tarefa.resultado = dados;
      tarefa.estado = 'pronto';
      tarefa.terminadoEm = new Date().toISOString();
      console.log(`[periodo:pronto] ${de} a ${ate}: ${dados.registros.length} contagens`);
    })
    .catch((err) => {
      if (tarefa.token !== token) return;
      tarefa.estado = 'erro';
      tarefa.erro = err.message;
      tarefa.terminadoEm = new Date().toISOString();
      console.error('[periodo:erro]', err.message);
    });

  return estado();
}

function estado() {
  return {
    estado: tarefa.estado,
    de: tarefa.de,
    ate: tarefa.ate,
    progresso: tarefa.progresso,
    iniciadoEm: tarefa.iniciadoEm,
    terminadoEm: tarefa.terminadoEm,
    erro: tarefa.erro,
    resumo: tarefa.resultado ? resumir(tarefa.resultado) : null,
    maxDias: MAX_DIAS,
  };
}

/** Para a varredura no fim da fatia atual. */
function cancelar() {
  if (tarefa.estado !== 'rodando') throw new Error('Nao ha extracao em andamento.');
  execucaoCancelada = tarefa.token;
  return { cancelando: true };
}

/** True enquanto a varredura longa esta ocupando o WhatsApp. */
function estaRodando() {
  return tarefa.estado === 'rodando';
}

module.exports = {
  iniciar,
  cancelar,
  estado,
  estaRodando,
  planilha,
  MAX_DIAS,
  // Expostos pro teste: e o cruzamento que decide quem "ignorou a cobranca",
  // e errar nele acusa loja que respondeu (ou inocenta quem nao respondeu).
  cruzarCobrancas,
  resumir,
};
