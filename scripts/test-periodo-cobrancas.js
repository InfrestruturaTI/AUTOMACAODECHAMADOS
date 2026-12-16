/**
 * Bateria do cruzamento cobranca x contagem.
 *
 * E o numero que vai ser mostrado pro time ("a loja ignorou N cobrancas"),
 * entao errar aqui acusa quem respondeu ou inocenta quem nao respondeu.
 *
 *   node scripts/test-periodo-cobrancas.js
 */
const { cruzarCobrancas } = require('../src/tablets/extracaoPeriodo');
const { montarXlsx } = require('../src/tablets/planilhaXlsx');

let falhas = 0;
function ok(condicao, titulo, detalhe = '') {
  if (!condicao) falhas += 1;
  console.log(`${condicao ? 'OK   ' : 'FALHA'} ${titulo}${detalhe ? ` -> ${detalhe}` : ''}`);
}

const ts = (dia, hora) => Math.floor(Date.parse(`${dia}T${hora}:00Z`) / 1000);

function cobranca(dia, hora, lojas) {
  return { grupo: 'G', lojas, dia, turno: 'almoco', quando: `${dia}T${hora}:00Z`, timestamp: ts(dia, hora), trecho: 'contagem de tablets' };
}
function contagem(sigla, dia, hora) {
  return { sigla, dia, timestamp: ts(dia, hora) };
}

console.log('--- cruzamento ---');

// Respondeu depois da cobranca, no mesmo dia.
let r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AS'])], [contagem('CP AS', '2026-09-10', '14:00')]);
ok(r.length === 1 && r[0].atendida === true, 'resposta depois da cobranca conta como atendida');

// Nao respondeu.
r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AS'])], []);
ok(r.length === 1 && r[0].atendida === false, 'sem resposta = ignorada');

// Respondeu ANTES da cobranca: a cobranca seguinte continua sem resposta.
r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AS'])], [contagem('CP AS', '2026-09-10', '11:00')]);
ok(r[0].atendida === false, 'contagem anterior a cobranca nao atende a cobranca');

// Respondeu so no dia seguinte.
r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AS'])], [contagem('CP AS', '2026-09-11', '14:00')]);
ok(r[0].atendida === false, 'resposta no dia seguinte nao salva a cobranca de ontem');

// Grupo de duas lojas: uma responde, a outra nao.
r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AC', 'NZ AC'])], [contagem('CP AC', '2026-09-10', '14:00')]);
ok(r.length === 2, 'grupo de duas lojas gera duas cobrancas');
ok(r.find((x) => x.sigla === 'CP AC').atendida === true, '  a que respondeu conta como atendida');
ok(r.find((x) => x.sigla === 'NZ AC').atendida === false, '  a que nao respondeu conta como ignorada');

// Dois turnos no mesmo dia: a contagem do almoco nao atende a do jantar.
r = cruzarCobrancas(
  [cobranca('2026-09-10', '13:00', ['CP AS']), { ...cobranca('2026-09-10', '20:00', ['CP AS']), turno: 'jantar' }],
  [contagem('CP AS', '2026-09-10', '14:00')]
);
ok(r.filter((x) => x.atendida).length === 1, 'contagem do almoco nao atende a cobranca do jantar');

// Contagem de OUTRA loja nao conta.
r = cruzarCobrancas([cobranca('2026-09-10', '13:00', ['CP AS'])], [contagem('NZ AS', '2026-09-10', '14:00')]);
ok(r[0].atendida === false, 'contagem de outra loja nao atende');

console.log('\n--- planilha ---');
const buf = montarXlsx([
  { nome: 'Resumo', linhas: [['Loja', 'Tablets'], ['Caminito Águas Claras', 84]], larguras: [30, 10] },
  { nome: 'Cobranças ignoradas', linhas: [['Data', 'Sigla'], ['10/09/2026', 'NZ AC']], larguras: [12, 9] },
]);
const texto = buf.toString('latin1');
ok(buf.length > 1000, 'xlsx tem conteudo', `${buf.length} bytes`);
ok(texto.startsWith('PK'), 'assinatura de ZIP');
ok(texto.includes('xl/worksheets/sheet2.xml'), 'duas abas no pacote');

console.log(`\n${falhas === 0 ? 'TUDO OK' : `${falhas} FALHA(S)`}`);
process.exit(falhas === 0 ? 0 : 1);
