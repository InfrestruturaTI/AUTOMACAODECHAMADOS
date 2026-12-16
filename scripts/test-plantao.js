/**
 * Confere que o painel manda exatamente o que os scripts mandariam.
 *
 * A parte que quebra em silencio e a rotacao: se a dupla de plantao ou a
 * variacao de texto sair diferente da do script, o grupo recebe a mensagem
 * errada e ninguem liga o erro ao painel.
 *
 *   node scripts/test-plantao.js
 */
const {
  montarAbertura,
  montarEncerramento,
  responsaveisDoDia,
  diasDesdeReferencia,
  indiceDoDia,
} = require('../src/plantao/plantaoService');
const mensagens = require('../src/plantao/mensagens.json');

let falhas = 0;
function ok(condicao, titulo, detalhe = '') {
  if (!condicao) falhas += 1;
  console.log(`${condicao ? 'OK   ' : 'FALHA'} ${titulo}${detalhe ? ` -> ${detalhe}` : ''}`);
}

// Em 01/08/2026 a escala era Larissa e Gustavo (a referencia do script).
const emBrasilia = (iso) => new Date(`${iso}T15:00:00Z`); // 12h de Brasilia

console.log('--- rotacao da dupla (igual ao enviar_tudo_10h.py) ---');
ok(diasDesdeReferencia(emBrasilia('2026-08-01')) === 0, 'dia 0 = 01/08/2026');
ok(responsaveisDoDia(emBrasilia('2026-08-01')).startsWith('Larissa'), 'dia par -> Larissa e Gustavo', responsaveisDoDia(emBrasilia('2026-08-01')));
ok(responsaveisDoDia(emBrasilia('2026-08-02')).startsWith('Brayan'), 'dia impar -> Brayan e Kauã', responsaveisDoDia(emBrasilia('2026-08-02')));
ok(responsaveisDoDia(emBrasilia('2026-08-03')).startsWith('Larissa'), 'volta a alternar no dia seguinte');
ok(diasDesdeReferencia(emBrasilia('2026-09-27')) === 57, 'contagem de dias bate em 27/09/2026', String(diasDesdeReferencia(emBrasilia('2026-09-27'))));

// O script escolhe a variacao com `dias_passados % len(opcoes)`.
console.log('\n--- rotacao do texto ---');
for (const [dia, esperado3] of [
  ['2026-08-01', 0],
  ['2026-08-02', 1],
  ['2026-08-03', 2],
  ['2026-08-04', 0],
]) {
  ok(indiceDoDia(3, emBrasilia(dia)) === esperado3, `${dia} -> variacao ${esperado3 + 1} de 3`, String(indiceDoDia(3, emBrasilia(dia)) + 1));
}

// Fuso: o servidor roda em UTC. As 22h de Brasilia ja e o dia seguinte em UTC,
// e um erro aqui trocaria a dupla no meio do plantao.
console.log('\n--- fuso ---');
const noite = new Date('2026-08-02T01:30:00Z'); // 01/08 22h30 em Brasilia
ok(diasDesdeReferencia(noite) === 0, 'encerramento das 22h ainda conta como o mesmo dia', String(diasDesdeReferencia(noite)));
ok(responsaveisDoDia(noite).startsWith('Larissa'), 'a dupla nao troca no meio da noite');

// ------------------------------------------------------------------ conteudo

(async () => {
  console.log('\n--- conteudo (sem tocar no WhatsApp) ---');
  const abertura = await montarAbertura(emBrasilia('2026-08-01'));
  const encerramento = await montarEncerramento(emBrasilia('2026-08-01'));

  ok(abertura.blocos.length === 3, 'abertura tem os 3 blocos do script', abertura.blocos.map((b) => b.chave).join(', '));
  ok(encerramento.blocos.length === 1, 'encerramento tem 1 bloco');

  const porChave = Object.fromEntries(abertura.blocos.map((b) => [b.chave, b]));
  ok(porChave.plantao.grupos.length === 15, 'plantao vai para 15 grupos', String(porChave.plantao.grupos.length));
  ok(porChave.tablets.grupos.length === 10, 'tablets vai para 10 grupos', String(porChave.tablets.grupos.length));
  ok(porChave.pausas.grupos.length === 15, 'pausas usa a mesma lista do plantao', String(porChave.pausas.grupos.length));
  ok(encerramento.blocos[0].grupos.length === 15, 'encerramento vai para 15 grupos');

  const textoPlantao = porChave.plantao.opcoes[porChave.plantao.escolhida];
  ok(!/\{responsaveis\}/.test(textoPlantao), 'o {responsaveis} foi substituido no texto');
  ok(textoPlantao.includes('Larissa Castro e Gustavo Pereira'), 'a dupla do dia entrou no texto');
  ok(textoPlantao.includes('PLANTÃO ABERTO'), 'acentuacao preservada', textoPlantao.slice(0, 24));
  ok(textoPlantao.includes('🟢'), 'emoji preservado');

  const textoFim = encerramento.blocos[0].opcoes[encerramento.blocos[0].escolhida];
  ok(textoFim.startsWith('Boa noite!'), 'saudacao do encerramento', textoFim.slice(0, 18));
  ok(textoFim.includes('+55 61 3536-5800'), 'telefone da Colibri no texto');
  ok(!/\{s\}/.test(textoFim), 'nao sobrou placeholder no encerramento');

  // O texto tem que ser byte a byte o do arquivo - o painel nao reescreve nada.
  ok(
    encerramento.blocos[0].opcoes.every((t, i) => t === mensagens.encerramento[i]),
    'encerramento identico ao do arquivo'
  );
  ok(
    porChave.tablets.opcoes.every((t, i) => t === mensagens.abertura.tablets[i]),
    'tablets identico ao do arquivo'
  );

  console.log(`\n${falhas === 0 ? 'TUDO OK' : `${falhas} FALHA(S)`}`);
  process.exit(falhas === 0 ? 0 : 1);
})();
