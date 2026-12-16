/**
 * Bateria do agrupamento de chamados de suporte.
 *
 * Uma mensagem = UM chamado. A lista de ajustes de cardapio do Caminito Asa Sul
 * (02/10) virou 18 chamados (#5188 a #5205) e 18 avisos no grupo - o time trata
 * aquilo como um servico so.
 *
 *   node scripts/test-chamado-agrupado.js
 */
const { tituloDoChamado, buildChamadoMessage } = require('../src/pipeline/chamadoAgrupado');

let falhas = 0;
function ok(condicao, titulo, detalhe = '') {
  if (!condicao) falhas += 1;
  console.log(`${condicao ? 'OK   ' : 'FALHA'} ${titulo}${detalhe ? ` -> ${detalhe}` : ''}`);
}

// Os 18 titulos que a IA extraiu da mensagem real.
const AJUSTES = [
  'Pacha Merlot alocado nos uruguaios, corrigir para chilenos',
  'ajustar valor do Caipimessi para 27,90',
  'ajustar valor das capiroskas de frutas para 27,90',
  'adicionar descrição nas caipiroscas',
  'adicionar descrição ao Alfredo Spritz',
  'adicionar descrição aos drinks de cachaça',
  'ajustar valor dos drinks de cachaça para 24,90',
  'adicionar descrição ao preparo Cozumel',
  'ajustar valor do Carajillo para 27,90',
  'adicionar descrição ao Coco com abacaxi zero',
  'adicionar foto ao Coco com abacaxi zero no hub',
  'ajustar valor do Coco com abacaxi zero para 22,90',
  'adicionar descrição nas doses de cachaça germana e Vale Verde',
  'adicionar descrição em todas as doses de gin',
  'adicionar descrição nas doses de Licor',
  'adicionar descrição nas doses de tequila e Campari',
  'adicionar descrição em todos os acompanhamentos',
  'ajustar valor do acompanhamento Arroz de brócolis para 29,90',
];

console.log('--- titulo do chamado ---');

const umSo = tituloDoChamado(['KDS principal caminito muito lento']);
ok(umSo === 'KDS principal caminito muito lento', 'pedido unico mantem o titulo intacto', umSo);

const titulo = tituloDoChamado(AJUSTES);
console.log(`   titulo gerado: "${titulo}"`);
ok(titulo.length <= 200, 'titulo nao vira paragrafo', `${titulo.length} chars`);
ok(titulo.includes(AJUSTES[0]), 'comeca pelo primeiro pedido');
ok(/\(\+\d+ itens\)$/.test(titulo), 'diz quantos itens ficaram de fora');

const dois = tituloDoChamado(['item A', 'item B']);
ok(dois === 'item A; item B', 'dois pedidos cabem inteiros, sem "+0 itens"', dois);

const tres = tituloDoChamado(['item A', 'item B', 'item C']);
ok(tres === 'item A; item B (+1 item)', 'singular quando sobra so um', tres);

// Titulo unico gigantesco nao pode estourar o campo.
const gigante = tituloDoChamado([`${'x'.repeat(400)}`, 'outro']);
ok(gigante.length <= 200, 'titulo gigante e cortado', `${gigante.length} chars`);

console.log('\n--- mensagem no grupo ---');

const extracted = { requesterId: null, waId: '123@g.us' };
const resultados = [{ store: { name: 'Caminito Asa Sul' }, ticketNumber: 5188 }];

const umaSo = buildChamadoMessage({ descricoes: [AJUSTES[0]], results: resultados, extracted });
ok(umaSo.text.includes('Assunto: ' + AJUSTES[0]), 'pedido unico: assunto numa linha so');
ok(!umaSo.text.includes('•'), '  sem lista com marcador');

const lista = buildChamadoMessage({ descricoes: AJUSTES, results: resultados, extracted });
const marcadores = (lista.text.match(/^• /gm) || []).length;
ok(lista.text.includes('Assunto (18 itens):'), 'varios pedidos: assunto diz a quantidade');
ok(marcadores === 18, '  lista os 18 itens pro grupo conferir', `${marcadores} marcadores`);
ok((lista.text.match(/Número: #/g) || []).length === 1, '  UM numero de chamado, nao 18');
ok(lista.text.includes('chamado foi aberto'), '  texto no singular');

console.log(`\n${falhas === 0 ? 'TUDO OK' : `${falhas} FALHA(S)`}`);
process.exit(falhas === 0 ? 0 : 1);
