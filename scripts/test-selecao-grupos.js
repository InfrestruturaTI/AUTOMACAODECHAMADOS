/**
 * Bateria da selecao de destinos.
 *
 * O que se protege aqui: a selecao so RESTRINGE a lista que o servidor montou.
 * Se um id qualquer vindo do navegador virasse destino, todo botao do painel
 * seria um "mande o que quiser pra qualquer grupo do WhatsApp".
 *
 *   node scripts/test-selecao-grupos.js
 */
const { selecionarGrupos } = require('../src/waha/selecionarGrupos');
const { listGroups } = require('../src/waha/broadcast');

let falhas = 0;
function ok(condicao, titulo, detalhe = '') {
  if (!condicao) falhas += 1;
  console.log(`${condicao ? 'OK   ' : 'FALHA'} ${titulo}${detalhe ? ` -> ${detalhe}` : ''}`);
}

function recusa(fn, titulo) {
  try {
    fn();
    ok(false, titulo, 'nao recusou');
  } catch (err) {
    ok(err.codigo === 'selecao', titulo, err.codigo === 'selecao' ? err.message : `codigo errado: ${err.codigo}`);
  }
}

const LISTA = [
  { id: 'a@g.us', label: 'Nazo Asa Sul' },
  { id: 'b@g.us', label: 'Nazo Goiânia' },
  { id: 'c@g.us', label: 'Caminito Asa Norte' },
];

console.log('--- regras basicas ---');
ok(selecionarGrupos(LISTA, null).length === 3, 'sem selecao = lista inteira (comportamento antigo)');
ok(selecionarGrupos(LISTA, undefined).length === 3, 'undefined tambem vale como lista inteira');
ok(selecionarGrupos(LISTA, ['a@g.us']).length === 1, 'um marcado = um destino');
ok(
  selecionarGrupos(LISTA, ['a@g.us', 'a@g.us']).length === 1,
  'id repetido nao duplica o envio'
);
ok(
  selecionarGrupos(LISTA, ['c@g.us', 'a@g.us']).map((g) => g.id).join(',') === 'a@g.us,c@g.us',
  'mantem a ordem da tela, nao a ordem do clique'
);

console.log('\n--- o que tem que ser recusado ---');
recusa(() => selecionarGrupos(LISTA, []), 'lista vazia');
recusa(() => selecionarGrupos(LISTA, ['   ']), 'so espacos em branco');
recusa(() => selecionarGrupos(LISTA, 'a@g.us'), 'string no lugar de lista');
recusa(() => selecionarGrupos(LISTA, ['999@g.us']), 'id que nao esta na lista do servidor');
recusa(() => selecionarGrupos(LISTA, ['a@g.us', '999@g.us']), 'um id valido + um invalido (nao envia pra nenhum)');

console.log('\n--- o caso real: todos os Nazo menos o de Goiania ---');
const grupos = listGroups();
const nazo = grupos.filter((g) => /nazo/i.test(g.label));
const semGoiania = nazo.filter((g) => !/goi[âa]nia/i.test(g.label));
console.log(`   grupos com Nazo: ${nazo.length}`);
for (const g of nazo) console.log(`     ${/goi[âa]nia/i.test(g.label) ? '[fora]' : '[ok]  '} ${g.label}`);

const escolhidos = selecionarGrupos(grupos, semGoiania.map((g) => g.id), 'destinos');
ok(escolhidos.length === semGoiania.length, `sobram ${semGoiania.length} destinos`, String(escolhidos.length));
ok(!escolhidos.some((g) => /goi[âa]nia/i.test(g.label)), 'Goiania ficou de fora');
ok(escolhidos.every((g) => /nazo/i.test(g.label)), 'so grupos com Nazo');
ok(escolhidos.length < grupos.length, 'e menos que a lista inteira', `${escolhidos.length} de ${grupos.length}`);

console.log(`\n${falhas === 0 ? 'TUDO OK' : `${falhas} FALHA(S)`}`);
process.exit(falhas === 0 ? 0 : 1);
