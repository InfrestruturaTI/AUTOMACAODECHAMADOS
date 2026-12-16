/**
 * Une as rodadas da extracao num conjunto so.
 *
 * Cada rodada leu um pedaco diferente do periodo (e algumas falharam em grupos
 * que outras conseguiram), entao nenhuma sozinha e completa. A uniao e o que
 * mais se aproxima do que existe de fato nos grupos.
 *
 * Regra de desempate: mesma mensagem (mesmo grupo, mesmo instante) lida por
 * duas rodadas vale pela rodada MAIS NOVA - e a que rodou com o parser
 * corrigido. E assim que o FB01 fica com os 13 reais em vez dos 11 que vieram
 * do relogio da mensagem.
 *
 *   node scripts/unir-rodadas-tablets.js saida-tablets/rodadas saida-tablets
 */
const fs = require('fs');
const path = require('path');

// Da mais antiga pra mais nova - a ordem define quem ganha no desempate.
const ORDEM = ['contagens-antes-correcao.json', 'base.json', 'base2.json', 'contagens.json'];

const entrada = process.argv[2] || 'saida-tablets/rodadas';
const saida = process.argv[3] || 'saida-tablets';

/**
 * Registros que o parser antigo criou e que sao comprovadamente falsos.
 *
 * Os tres sairam de mensagens que nao falam de tablet - e so apareceram porque
 * o numero era absurdo (240 tablets num Fosters, 99 num Nazo de 59). O parser
 * ja foi corrigido e tem teste pra cada um; a lista existe pra limpar o que
 * ficou nas rodadas antigas, sem precisar reler o mes inteiro.
 *
 * Cada mensagem e lida isolada das outras, entao descartar estes nao esconde
 * contagem nenhuma: um lixo numa mensagem nao afeta a leitura das demais.
 */
const QUARENTENA = [
  { trecho: '* pao 240 und', motivo: 'lista de insumo (pao), nao tablet' },
  { trecho: '* pao 1.020 und', motivo: 'milhar lido como 20' },
  { trecho: '*NAZO GYN HOJE - 99 |  *', motivo: 'apelido seguido de numero que nao e contagem' },
];

function emQuarentena(r) {
  return QUARENTENA.find((q) => (r.trecho ?? '').trim() === q.trecho);
}

const porMensagem = new Map(); // grupo|timestamp -> registro
const conflitos = [];
const descartados = [];

for (const arquivo of ORDEM) {
  const caminho = path.join(entrada, arquivo);
  if (!fs.existsSync(caminho)) continue;

  const { registros } = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  for (const r of registros) {
    const ruim = emQuarentena(r);
    if (ruim) {
      if (!descartados.some((d) => d.trecho === r.trecho && d.quando === r.quando)) {
        descartados.push({ quando: r.quando, sigla: r.sigla, quantidade: r.quantidade, trecho: r.trecho, motivo: ruim.motivo });
      }
      continue;
    }

    const chave = `${r.grupo}|${r.timestamp}`;
    const anterior = porMensagem.get(chave);

    if (anterior && anterior.quantidade !== r.quantidade) {
      conflitos.push({
        quando: r.quando,
        sigla: r.sigla,
        antes: anterior.quantidade,
        agora: r.quantidade,
        trecho: r.trecho,
        arquivo,
      });
    }
    porMensagem.set(chave, r);
  }
  console.log(`${arquivo}: ${registros.length} registros -> acumulado ${porMensagem.size}`);
}

const registros = [...porMensagem.values()].sort((a, b) => a.timestamp - b.timestamp);

if (descartados.length) {
  console.log('\ndescartados por serem falso positivo do parser antigo:');
  for (const d of descartados) {
    console.log(`  ${d.quando.slice(0, 16)} ${d.sigla}: ${d.quantidade} - ${d.motivo}  "${d.trecho}"`);
  }
}

if (conflitos.length) {
  console.log('\nmesma mensagem lida com numeros diferentes (vale a leitura mais nova):');
  for (const c of conflitos) {
    console.log(`  ${c.quando.slice(0, 16)} ${c.sigla}: ${c.antes} -> ${c.agora}  "${c.trecho.slice(0, 60)}"`);
  }
}

const periodo = JSON.parse(fs.readFileSync(path.join(entrada, 'contagens.json'), 'utf8')).periodo;
fs.mkdirSync(saida, { recursive: true });
fs.writeFileSync(
  path.join(saida, 'contagens.json'),
  JSON.stringify({ periodo, registros, falhas: [], truncados: [], uniaoDeRodadas: ORDEM }, null, 1)
);

// Por loja e por dia vale a ULTIMA contagem do dia.
const ultima = new Map();
for (const r of registros) ultima.set(`${r.sigla}|${r.dia}`, r);

const dias = [...new Set(registros.map((r) => r.dia))].sort();
const siglas = [...new Set(registros.map((r) => r.sigla))].sort();

const csv = ['data;turno;sigla;loja;quantidade;observacao;grupo;autor;mensagem'];
for (const r of registros) {
  csv.push(
    [r.dia, r.turno, r.sigla, r.loja, r.quantidade, r.observacao ?? '', r.grupo, r.autor ?? '', (r.trecho ?? '').replace(/[;\n\r]/g, ' ')].join(';')
  );
}
fs.writeFileSync(path.join(saida, 'contagens.csv'), '﻿' + csv.join('\n'), 'utf8');

const pivot = [['data', ...siglas].join(';')];
for (const dia of dias) {
  pivot.push([dia, ...siglas.map((s) => ultima.get(`${s}|${dia}`)?.quantidade ?? '')].join(';'));
}
fs.writeFileSync(path.join(saida, 'por-dia.csv'), '﻿' + pivot.join('\n'), 'utf8');

console.log(`\nuniao: ${registros.length} contagens | ${dias.length} dias | ${siglas.length} lojas`);
console.log('\nresumo por loja:');
for (const s of siglas) {
  const rs = registros.filter((r) => r.sigla === s);
  const d = new Set(rs.map((r) => r.dia));
  const vals = [...new Set(rs.map((r) => r.quantidade))].sort((a, b) => a - b);
  const ult = rs[rs.length - 1];
  console.log(`  ${s.padEnd(8)} ${String(d.size).padStart(2)} dias | valores: ${vals.join(', ')} | ultima: ${ult.quantidade} em ${ult.dia}`);
}
