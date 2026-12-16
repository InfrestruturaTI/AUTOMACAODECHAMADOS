/**
 * Extracao historica da contagem de tablets.
 *
 * O botao do painel le no maximo 3 dias: ele existe pra fechar o dia, e ler
 * fundo faz o WAHA engasgar (medido - 360 mensagens por grupo levou a varredura
 * de 112s pra 417s e derrubou 6 grupos com 422). Para um periodo longo o jeito
 * e outro: paginar PARA TRAS em janelas pequenas, com pouca concorrencia, e
 * aceitar que demora.
 *
 * Roda DENTRO do container do app (`docker exec`), porque o encaminhamento de
 * porta do Docker pro WAHA esta caido no host - de dentro da rede do Docker a
 * sessao responde normalmente.
 *
 *   node scripts/extrair-tablets-periodo.js --de=2026-09-01 --ate=2026-10-01
 */
const fs = require('fs');
const path = require('path');
const { listarGruposDeLoja } = require('../src/tablets/tabletCountService');
const { fetchMessages } = require('../src/waha/wahaClient');
const { parseTabletCount } = require('../src/tablets/parseTabletCount');
const { resolveStore, STORES } = require('../src/tablets/storeAliases');

const arg = (nome, padrao) => {
  const achado = process.argv.find((a) => a.startsWith(`--${nome}=`));
  return achado ? achado.split('=')[1] : padrao;
};

const DE = arg('de', '2026-09-01');
const ATE = arg('ate', '2026-10-01');
const SAIDA = arg('saida', '/app/saida-tablets');

/**
 * `--refazer=<contagens.json>` repete SO os pares (grupo, fatia) que falharam
 * na rodada anterior, e junta o que achar ao que ja existia.
 *
 * Existe porque a primeira rodada completa perdeu 30% das leituras por
 * sobrecarga do WAHA - e refazer o mes inteiro para recuperar 66 leituras
 * custaria horas. Com `--concorrencia=2 --timeout=120000` as mesmas leituras
 * passam.
 */
const REFAZER = arg('refazer', null);
const FILTRO = arg('filtro', null);

/**
 * `--mesclar=<arquivo>` junta o resultado ao de uma rodada anterior, e
 * `--somente=<regex>` limita quais grupos sao lidos.
 *
 * Os dois juntos servem pra reler um pedaco do periodo depois de corrigir o
 * parser, sem jogar fora o que ja estava certo nem pagar o mes inteiro de novo.
 */
const MESCLAR = arg('mesclar', null);
const SOMENTE = arg('somente', null);
const CONC = Number(arg('concorrencia', 5));
const TIMEOUT = Number(arg('timeout', 0)) || null;

// Datas chegam como dia de Brasilia; o WhatsApp carimba em UTC.
const inicio = Math.floor(Date.parse(`${DE}T03:00:00Z`) / 1000);
const fim = Math.floor(Date.parse(`${ATE}T03:00:00Z`) / 1000);

const MSGS_POR_PAGINA = 150;
const CONCORRENCIA = CONC;

/**
 * O periodo e lido em fatias curtas, e nao de uma vez.
 *
 * Medido: pedir 31 dias de um grupo demora ~2 minutos - o WAHA parece varrer o
 * historico inteiro pra aplicar o filtro, entao o custo acompanha o TAMANHO DA
 * JANELA, nao a quantidade de mensagens devolvidas. Em janelas de 3 dias o
 * mesmo grupo responde em segundos; a varredura completa dos 51 grupos em 3
 * dias levou 110s.
 *
 * Mesmo trabalho, duas ordens de grandeza de diferenca.
 */
const DIAS_POR_FATIA = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emBrasilia = (epoch) => new Date((epoch - 3 * 3600) * 1000);
const diaDe = (epoch) => emBrasilia(epoch).toISOString().slice(0, 10);
const turnoDe = (epoch) => (emBrasilia(epoch).getUTCHours() < 15 ? 'almoco' : 'jantar');

/** As fatias de tempo que cobrem o periodo, da mais antiga pra mais nova. */
function fatias() {
  const passo = DIAS_POR_FATIA * 86400;
  const out = [];
  for (let de = inicio; de < fim; de += passo) {
    out.push({ de, ate: Math.min(de + passo - 1, fim) });
  }
  return out;
}

/** Uma fatia de um grupo, com uma segunda chance em caso de 422/timeout. */
async function lerFatia(grupo, fatia) {
  const pedido = { limit: MSGS_POR_PAGINA, desde: fatia.de, ate: fatia.ate, timeoutMs: TIMEOUT };
  try {
    return await fetchMessages(grupo.id, pedido);
  } catch (err) {
    const erro = err.response?.data?.message ?? err.message;
    // 422 e timeout aqui sao WAHA sobrecarregado, nao fim de dados.
    await sleep(2000);
    try {
      return await fetchMessages(grupo.id, pedido);
    } catch (err2) {
      throw new Error(`${erro} (e na repeticao: ${err2.response?.data?.message ?? err2.message})`);
    }
  }
}

/**
 * Lembrete de contagem disparado pela propria TI.
 *
 * E a "cobranca": a mensagem que pede a contagem. Vem sempre do bot (fromMe) e
 * fala de contagem E de tablet - as duas palavras juntas, pra nao confundir com
 * contagem de chopp ou de insumo, que tambem circulam nesses grupos.
 */
function ehCobranca(m) {
  if (!m.fromMe) return false;
  const texto = m.body ?? '';
  return /contagem|envio/i.test(texto) && /tablets?/i.test(texto);
}

function cobrancasDe(grupo, mensagens) {
  return mensagens
    .filter((m) => m.timestamp >= inicio && m.timestamp <= fim && ehCobranca(m))
    .map((m) => ({
      grupo: grupo.name,
      grupoId: grupo.id,
      lojas: grupo.lojas.map((l) => l.sigla),
      dia: diaDe(m.timestamp),
      turno: turnoDe(m.timestamp),
      quando: new Date(m.timestamp * 1000).toISOString(),
      timestamp: m.timestamp,
      trecho: (m.body ?? '').replace(/\n+/g, ' ').slice(0, 90),
    }));
}

function registrosDo(grupo, mensagens) {
  const saida = [];

  for (const m of mensagens) {
    if (m.fromMe) continue; // o lembrete do proprio bot traz "Exemplo: NZ AS: 22"
    if (m.timestamp < inicio || m.timestamp > fim) continue;

    const contagem = parseTabletCount(m.body ?? '');
    if (!contagem) continue;

    const alvo = resolveStore(contagem.textoLoja ?? m.body ?? '', grupo.lojas);
    if (!alvo) continue;

    saida.push({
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

  return saida;
}

(async () => {
  console.log(`periodo: ${DE} a ${ATE} (Brasilia)`);
  const todos = await listarGruposDeLoja();
  const somente = SOMENTE ? new RegExp(SOMENTE, 'i') : null;
  const grupos = somente ? todos.filter((g) => somente.test(g.name)) : todos;
  console.log(`grupos de loja: ${grupos.length}${somente ? ` (de ${todos.length}, filtrados por "${SOMENTE}")` : ''}`);

  const janelas = fatias();
  console.log(`fatias de ${DIAS_POR_FATIA} dias: ${janelas.length}`);

  const registros = [];
  const falhas = [];
  const truncados = new Set();
  const vistos = new Set();
  const cobrancas = [];
  const cobrancasVistas = new Set();
  let mensagensTotais = 0;

  // Modo "mesclar": parte do resultado anterior e so acrescenta o que achar.
  // Usado pra reler um pedaco do periodo depois de corrigir o parser.
  const descartadosPorGrupo = new Map();
  if (MESCLAR) {
    const anterior = JSON.parse(fs.readFileSync(MESCLAR, 'utf8'));
    const relidos = somente ? new Set(todos.filter((g) => somente.test(g.name)).map((g) => g.name)) : new Set();
    let descartados = 0;

    for (const r of anterior.registros) {
      // Registro de grupo que vai ser relido e descartado: o novo vem com o
      // parser corrigido, e manter os dois lados daria numero duplicado.
      //
      // Guardado em `descartadosPorGrupo` em vez de jogado fora: se a releitura
      // daquele grupo falhar, o antigo volta. Sem isso, uma falha de rede apaga
      // dado bom - foi o que derrubou o CP AS de 16 pra 10 dias numa rodada.
      if (relidos.has(r.grupo)) {
        descartados += 1;
        if (!descartadosPorGrupo.has(r.grupo)) descartadosPorGrupo.set(r.grupo, []);
        descartadosPorGrupo.get(r.grupo).push(r);
        continue;
      }
      const chave = `${r.grupo}|${r.timestamp}|${r.sigla}|${r.quantidade}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      registros.push(r);
    }
    console.log(`mesclando: ${registros.length} contagens mantidas, ${descartados} descartadas pra releitura`);
  }

  // Modo "refazer": carrega a rodada anterior e so repete o que falhou nela.
  let aRefazer = null;
  if (REFAZER) {
    const anterior = JSON.parse(fs.readFileSync(REFAZER, 'utf8'));
    for (const r of anterior.registros) {
      const chave = `${r.grupo}|${r.timestamp}|${r.sigla}|${r.quantidade}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      registros.push(r);
    }

    const filtro = FILTRO ? new RegExp(FILTRO, 'i') : null;
    aRefazer = new Set(
      anterior.falhas.filter((f) => !filtro || filtro.test(f.grupo)).map((f) => `${f.grupo}|${f.fatia}`)
    );
    console.log(`refazendo ${aRefazer.size} leituras que falharam (de ${anterior.falhas.length}); ${registros.length} contagens ja existentes`);
  }

  for (let f = 0; f < janelas.length; f += 1) {
    const fatia = janelas[f];
    const rotulo = `${diaDe(fatia.de)}..${diaDe(fatia.ate)}`;
    const t0 = Date.now();
    let achadosNaFatia = 0;

    const fila = aRefazer ? grupos.filter((g) => aRefazer.has(`${g.name}|${rotulo}`)) : [...grupos];
    if (fila.length === 0) continue;
    const worker = async () => {
      while (fila.length) {
        const grupo = fila.shift();
        try {
          const mensagens = await lerFatia(grupo, fatia);
          mensagensTotais += mensagens.length;

          for (const c of cobrancasDe(grupo, mensagens)) {
            const chave = `${c.grupoId}|${c.timestamp}`;
            if (cobrancasVistas.has(chave)) continue;
            cobrancasVistas.add(chave);
            cobrancas.push(c);
          }

          // Bateu o teto da fatia: pode ter sobrado mensagem nao lida nela.
          if (mensagens.length >= MSGS_POR_PAGINA) truncados.add(`${grupo.name} (${rotulo})`);

          for (const reg of registrosDo(grupo, mensagens)) {
            const chave = `${reg.grupo}|${reg.timestamp}|${reg.sigla}|${reg.quantidade}`;
            if (vistos.has(chave)) continue;
            vistos.add(chave);
            registros.push(reg);
            achadosNaFatia += 1;
          }
        } catch (err) {
          falhas.push({ grupo: grupo.name, fatia: rotulo, erro: String(err.message).slice(0, 160) });
          console.error(`   FALHA ${grupo.name}: ${err.message}`);
        }
      }
    };
    await Promise.all(Array.from({ length: CONCORRENCIA }, worker));

    console.log(
      `[${f + 1}/${janelas.length}] ${rotulo} - ${fila.length} grupos, ${achadosNaFatia} contagens novas (${((Date.now() - t0) / 1000).toFixed(0)}s)`
    );
  }

  // Grupo que foi descartado pra releitura mas falhou em alguma fatia: devolve
  // o que ele tinha. Dado antigo e melhor que buraco.
  const gruposQueFalharam = new Set(falhas.map((f) => f.grupo));
  for (const [grupo, antigos] of descartadosPorGrupo) {
    if (!gruposQueFalharam.has(grupo)) continue;
    let devolvidos = 0;
    for (const r of antigos) {
      const chave = `${r.grupo}|${r.timestamp}|${r.sigla}|${r.quantidade}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      registros.push(r);
      devolvidos += 1;
    }
    if (devolvidos) console.log(`   ${grupo}: releitura falhou, ${devolvidos} contagens antigas devolvidas`);
  }

  registros.sort((a, b) => a.timestamp - b.timestamp);

  // Por loja e por dia vale a ULTIMA contagem do dia - e a leitura final, igual
  // a regra do painel.
  const porLojaDia = new Map();
  for (const r of registros) {
    porLojaDia.set(`${r.sigla}|${r.dia}`, r);
  }

  const dias = [...new Set(registros.map((r) => r.dia))].sort();
  const siglas = STORES.map((s) => s.sigla).filter((s) => registros.some((r) => r.sigla === s));

  fs.mkdirSync(SAIDA, { recursive: true });

  cobrancas.sort((a, b) => a.timestamp - b.timestamp);

  fs.writeFileSync(
    path.join(SAIDA, 'contagens.json'),
    JSON.stringify(
      { periodo: { de: DE, ate: ATE }, registros, cobrancas, falhas, truncados: [...truncados] },
      null,
      1
    )
  );

  const csv = ['data;turno;sigla;loja;quantidade;observacao;grupo;autor;mensagem'];
  for (const r of registros) {
    csv.push(
      [r.dia, r.turno, r.sigla, r.loja, r.quantidade, r.observacao ?? '', r.grupo, r.autor ?? '', (r.trecho ?? '').replace(/[;\n\r]/g, ' ')].join(';')
    );
  }
  fs.writeFileSync(path.join(SAIDA, 'contagens.csv'), '﻿' + csv.join('\n'), 'utf8');

  // Tabela dia x loja: e assim que da pra ver quem deixou de contar.
  const pivot = [['data', ...siglas].join(';')];
  for (const dia of dias) {
    pivot.push([dia, ...siglas.map((s) => porLojaDia.get(`${s}|${dia}`)?.quantidade ?? '')].join(';'));
  }
  fs.writeFileSync(path.join(SAIDA, 'por-dia.csv'), '﻿' + pivot.join('\n'), 'utf8');

  console.log(`\n${registros.length} contagens | ${mensagensTotais} mensagens lidas | ${dias.length} dias com registro`);
  console.log(`falhas: ${falhas.length} | fatias truncadas: ${truncados.size}`);
  console.log(`saida: ${SAIDA}`);

  console.log('\nresumo por loja:');
  for (const sigla of siglas) {
    const doLoja = registros.filter((r) => r.sigla === sigla);
    const diasComContagem = new Set(doLoja.map((r) => r.dia));
    const qtds = [...new Set(doLoja.map((r) => r.quantidade))].sort((a, b) => a - b);
    const ultimo = doLoja[doLoja.length - 1];
    console.log(
      `  ${sigla.padEnd(9)} ${String(diasComContagem.size).padStart(2)} dias | valores: ${qtds.join(', ')} | ultima: ${ultimo.quantidade} em ${ultimo.dia}`
    );
  }

  const semNada = STORES.filter((s) => !siglas.includes(s.sigla));
  if (semNada.length) console.log(`\nsem nenhuma contagem no periodo: ${semNada.map((s) => s.sigla).join(', ')}`);
  if (falhas.length) for (const f of falhas) console.log(`  FALHA ${f.grupo}: ${f.erro}`);
})().catch((e) => {
  console.error('ERRO', e.message);
  process.exit(1);
});
