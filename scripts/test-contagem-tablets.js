/**
 * Bateria da contagem de tablets.
 *
 * Parte 1 roda offline (parser puro, com mensagens reais dos grupos).
 * Parte 2 bate no WAHA e compara com a contagem conferida na mao em 23/09/2026.
 *
 *   node scripts/test-contagem-tablets.js          # so o parser
 *   node scripts/test-contagem-tablets.js --live   # parser + extracao real
 */
const { parseTabletCount } = require('../src/tablets/parseTabletCount');
const { STORES, resolveStore, storesForGroup, findByName } = require('../src/tablets/storeAliases');

let falhas = 0;

function ok(condicao, titulo, detalhe = '') {
  if (!condicao) falhas += 1;
  console.log(`${condicao ? 'OK   ' : 'FALHA'} ${titulo}${detalhe ? ` -> ${detalhe}` : ''}`);
}

// ---------------------------------------------------------------- parser

// Mensagens reais, copiadas dos grupos.
const DEVE_LER = [
  ['CP AS: 57\n@31474124345362', 57],
  ['CPAS : 57', 57],
  ['@31474124345362  \n*Contagem de Tablets*\nCP AS: 57', 57],
  ['Contagem de tablets\n\nCP AS 57\n\n@31474124345362', 57],
  ['CP AC :84', 84],
  ['CPAC:84', 84],
  ['Nz Ac: 43', 43],
  ['NZ SG: 24', 24],
  ['NZ : 39', 39],
  ['NZ : 39 tablet', 39],
  ['NZ ASS : 39 Tabletes', 39],
  ['NAZO Sul : 39 tabletes', 39],
  ['NZ GO - 59 tablets + 1 do som + 1 suflex', 59],
  ['Caminito parrilla sudoeste \nCaminito parrilla 26 tablets', 26],
  ['Nazo sudoeste \nNazo 24 tablets', 24],
  ['Fb03\nContagem : 10', 10],
  ['✅61 tablets.\n\n@31474124345362', 61],
  // Achados auditando a extracao de setembro: o relogio da mensagem virava a
  // contagem (lia 11 de "11:46" e ignorava os 13 reais), "Foster" sem o S nao
  // casava com nenhum apelido, e "13 unidades" sem rotulo era descartado.
  ['Contagem tablets  11:46  Foster Asa Sul  13 unidades', 13],
  ['Contagem tablets\n11:46\nFoster Asa Sul\n13 unidades', 13],
  ['Contagem de tablets 17:00\nCP AS: 57', 57],
  ['Contagem 11h\nCP AC : 84', 84],
  ['Total de 11 tablets. @31474124345362', 11],
  ['Tablet: 39 unidades.', 39],
];

const NAO_DEVE_LER = [
  ['CP AS \nMesa 100\nBudget Gerencial', 'vale de mesa'],
  ['Comandas: 198\nVenda: 20.023,91\nEncerradas: 27', 'fechamento de caixa'],
  ['Desconto aniversário \n100 reais \nFicha: 198 \nCP AS', 'desconto'],
  ['📋 Contagem de Barris de Chopp\nPRE CÂMARA  23', 'contagem de chopp'],
  ['05/08 - 150', 'data solta'],
  ['Briefing realizado às 17:50', 'briefing'],
  ['Segue escala 04/09', 'escala'],
  ['@31474124345362 pausem legumes grelhado nos tablets por favor.', 'pedido de pausa'],
  ['Até o momento 2 tablets estão com esse problema', 'relato de problema'],
  // Todos estes vieram da primeira extracao real e entraram como contagem.
  ['Total: 06', 'total de checklist'],
  ['Caipi caju vodka nacional tambem, valor correto 34,90', 'frase terminando em numero'],
  ['* pao 1.020 und', 'insumo em unidades'],
  ['Segue exemplo da FB01', 'frase citando a sigla'],
  ['Segue legenda do pop Back 19/09\nBatendo ponto: 07', 'legenda de POP'],
  ['Reuniao 14:30', 'horario solto'],
  ['Abertura as 11:00 e fechamento as 23:30', 'horarios sem contagem'],
  // Lixo que entrou na uniao das rodadas de setembro e so apareceu porque o
  // numero era absurdo (240 tablets num Fosters, 99 num Nazo que tem 59).
  ['Contagem de insumos\n* pao 240 und', 'insumo contado em unidades'],
  ['* pao 1.020 und', 'milhar lido como contagem (o "020")'],
  ['*NAZO GYN HOJE - 99 |  *', 'apelido + numero que nao e contagem'],
];

console.log('--- parser ---');
for (const [texto, esperado] of DEVE_LER) {
  const r = parseTabletCount(texto);
  ok(r?.quantidade === esperado, `le ${esperado}: "${texto.replace(/\n/g, ' | ').slice(0, 52)}"`, r ? `leu ${r.quantidade}` : 'nao leu nada');
}
for (const [texto, motivo] of NAO_DEVE_LER) {
  const r = parseTabletCount(texto);
  ok(r === null, `ignora ${motivo}`, r ? `leu ${r.quantidade}` : '');
}

// O lembrete traz "Exemplo: NZ AS: 22" - se virar contagem, toda loja que nao
// respondeu aparece com 22 tablets.
const { LEMBRETE_PADRAO } = require('../src/tablets/tabletCountService');
const doExemplo = parseTabletCount(LEMBRETE_PADRAO);
ok(doExemplo === null, 'ignora o "Exemplo: NZ AS: 22" do proprio lembrete', doExemplo ? `leu ${doExemplo.quantidade}` : '');

// ---------------------------------------------------------------- apelidos

console.log('\n--- resolucao de loja ---');
const lojasAC = ['Caminito Águas Claras', 'Nazo Águas Claras'].map(findByName);

ok(resolveStore('CP AC', lojasAC)?.store.name === 'Caminito Águas Claras', 'CP AC no grupo CP/NZ AC -> Caminito');
ok(resolveStore('Nz Ac', lojasAC)?.store.name === 'Nazo Águas Claras', 'Nz Ac no grupo CP/NZ AC -> Nazo');
ok(resolveStore('Caminito', lojasAC)?.store.name === 'Caminito Águas Claras', 'marca sozinha usa as lojas do grupo');
ok(resolveStore('61', [findByName('Caminito Asa Norte')])?.store.name === 'Caminito Asa Norte', 'grupo de uma loja so resolve sem apelido');
ok(resolveStore('61', lojasAC) === null, 'grupo de duas lojas sem apelido nao chuta');
ok(resolveStore('CP ASN', lojasAC)?.store.name === 'Caminito Asa Norte', 'apelido do texto ganha do grupo');

// As unidades Caju Limao nao usam tablet: nao recebem lembrete, nao sao
// varridas e nao podem ser confundidas com a loja vizinha.
console.log('\n--- lojas sem tablet (Caju) ---');
ok(!STORES.some((s) => s.sigla.startsWith('CJ')), 'nenhuma loja Caju na lista de contagem');
ok(resolveStore('CJ SIG: 12', [findByName('Nazo SIG')]) === null, 'contagem citando CJ e descartada, nao vira da loja do grupo');
ok(resolveStore('Caju Limao 30 tablets', [findByName('Caminito SIG')]) === null, 'marca Caju e descartada');
for (const [id, nome] of [
  ['120363406820480222@g.us', 'CJ ASN - SUPORTE E TI'],
  ['120363422447135126@g.us', 'CJ SIG - CAIXA, CANCELAMENTOS E DESCONTOS'],
  ['120363426315821979@g.us', 'CJ ITAIM - CAIXA, CANCELAMENTOS E DESCONTOS'],
  ['120363259413235658@g.us', 'Caixa Caju Limão Asa Norte'],
  ['120363419128681187@g.us', 'Caixas Caju Limão - CJAN / CJSG'],
  ['120363230257774350@g.us', 'EQUIPE GERENCIAL (OPERACIONAL) - CAJU LIMÃO ASA NORTE'],
]) {
  const nomes = storesForGroup(id, nome).map((s) => s.name);
  ok(nomes.length === 0, `grupo "${nome.slice(0, 40)}" fica de fora`, nomes.join(' + '));
}

console.log('\n--- resolucao de loja (continuacao) ---');
const nomesDeGrupo = [
  ['120363407371345394@g.us', 'CP ASS - CAIXA, CANCELAMENTOS E DESCONTOS', ['Caminito Asa Sul']],
  ['120363420161143733@g.us', 'CP/NZ AC - CAIXA, CANCELAMENTOS E DESCONTOS', ['Caminito Águas Claras', 'Nazo Águas Claras']],
  ['120363403971533150@g.us', 'NAZO GYN - CAIXA, CANCELAMENTOS E DESCONTOS', ['Nazo Goiânia']],
  ['120363426271333101@g.us', 'FB03 - CAIXA, CANCELAMENTOS E DESCONTOS', ['Fosters Águas Claras']],
  ['120363424267224668@g.us', 'CP/NZ SIG - CAIXA, CANCELAMENTOS E DESCONTOS', ['Caminito SIG', 'Nazo SIG']],
];
for (const [id, nome, esperado] of nomesDeGrupo) {
  const nomes = storesForGroup(id, nome).map((s) => s.name);
  ok(JSON.stringify(nomes) === JSON.stringify(esperado), `grupo "${nome.slice(0, 34)}"`, nomes.join(' + ') || 'nenhuma');
}

// ---------------------------------------------------------------- live

async function live() {
  const { startWatchdog, stopWatchdog, getSessionHealth } = require('../src/waha/sessionWatchdog');
  const { listarGruposDeLoja, extrairContagem } = require('../src/tablets/tabletCountService');

  console.log('\n--- extracao real (WAHA) ---');
  startWatchdog();
  for (let i = 0; i < 20 && !getSessionHealth().healthy; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!getSessionHealth().healthy) {
    console.log('FALHA sessao do WhatsApp indisponivel:', getSessionHealth().detail);
    falhas += 1;
    stopWatchdog();
    return;
  }

  const grupos = await listarGruposDeLoja();
  console.log(`grupos de loja encontrados: ${grupos.length}`);
  for (const g of grupos) console.log(`   ${g.name}  ->  ${g.lojas.map((l) => l.sigla).join(' + ')}`);

  const t0 = Date.now();
  // 3 dias e a janela mais larga que o painel oferece - testar alem disso seria
  // testar um caminho que ninguem usa.
  const r = await extrairContagem({ dias: 3 });
  console.log(`\nextracao levou ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  for (const l of r.lojas) {
    console.log(`   ${l.sigla.padEnd(9)} ${String(l.quantidade).padStart(3)}  ${l.quando.slice(0, 16)}  ${l.turno.padEnd(7)} ${l.via.padEnd(11)} "${l.trecho}"`);
  }
  console.log(`   total ${r.total} em ${r.lojas.length} lojas | sem contagem: ${r.semContagem.map((s) => s.sigla).join(', ') || 'nenhuma'}`);

  // Conferido na mao em 23/09/2026 lendo os grupos. Nao da pra exigir que TODAS
  // apareçam: contagem velha sai da janela conforme os dias passam. O que se
  // exige e que o numero extraido bata com o conferido, que nenhuma loja seja
  // inventada e que nenhum grupo fique sem ser lido.
  const ESPERADO = {
    'CP AC': 84,
    'CP ASN': 61,
    'CP AS': 57,
    'CP SIG': 26,
    'NZ AC': 43,
    'NZ AS': 39,
    'NZ GYN': 59,
    'NZ SIG': 24,
    FB03: 10,
  };

  ok(
    !grupos.some((g) => /\bCJ\b|CAJU/i.test(g.name)),
    'nenhum grupo Caju na varredura',
    grupos.filter((g) => /\bCJ\b|CAJU/i.test(g.name)).map((g) => g.name).join(', ')
  );
  console.log('');
  const lidas = Object.fromEntries(r.lojas.map((l) => [l.sigla, l.quantidade]));
  for (const [sigla, qtd] of Object.entries(lidas)) {
    ok(ESPERADO[sigla] === qtd, `${sigla} = ${qtd}`, ESPERADO[sigla] === undefined ? 'loja inesperada' : `conferido ${ESPERADO[sigla]}`);
  }
  ok(r.falhas.length === 0, 'todos os grupos foram lidos', r.falhas.map((f) => f.grupo).join(', '));

  const forasDaJanela = Object.keys(ESPERADO).filter((s) => !(s in lidas));
  if (forasDaJanela.length > 0) {
    console.log(`INFO  fora da janela de ${r.janela.dias} dias (contagem antiga): ${forasDaJanela.join(', ')}`);
  }

  stopWatchdog();
}

(async () => {
  if (process.argv.includes('--live')) await live();
  console.log(`\n${falhas === 0 ? 'TUDO OK' : `${falhas} FALHA(S)`}`);
  process.exit(falhas === 0 ? 0 : 1);
})();
