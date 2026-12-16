/**
 * Troca o responsavel de um lote de chamados, dividindo entre os novos.
 *
 * Feito como script (e nao na mao, chamado por chamado) porque sao dezenas de
 * linhas e a divisao tem que ser a mesma do painel: round-robin, um leva os
 * pares e o outro os impares.
 *
 * SEMPRE grava um backup do responsavel anterior antes de tocar em qualquer
 * coisa - e o que torna a operacao reversivel.
 *
 *   node scripts/reatribuir-chamados.js            # so mostra o que faria
 *   node scripts/reatribuir-chamados.js --aplicar  # grava
 */
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const config = require('../src/config');
const { getAccessToken } = require('../src/ticketing/supabaseAuth');

const DE = { id: '31095942-7ac5-49f8-bd15-eb398e8c3581', nome: 'Gustavo Pereira' };
const PARA = [
  { id: '76b08e5c-2584-449b-b76e-d32e9b81186a', nome: 'Brayan Rodrigues' },
  { id: '0a5cd575-10ea-4375-981a-909e705e5631', nome: 'Kauã Larsson' },
];

// 27/09/2026 no fuso de Brasilia (UTC-3). Usar o dia em UTC pegaria as 21h do
// dia 26 e perderia as 3 primeiras horas do dia 28.
const INICIO = '2026-09-27T03:00:00Z';
const FIM = '2026-09-28T03:00:00Z';

const aplicar = process.argv.includes('--aplicar');
const client = axios.create({ baseURL: config.supabase.url, timeout: 30000 });

(async () => {
  const token = await getAccessToken();
  const headers = { apikey: config.supabase.anonKey, Authorization: `Bearer ${token}` };

  const { data: alvos } = await client.get(
    '/rest/v1/tickets?select=id,ticket_number,description,assigned_to,status' +
      `&assigned_to=eq.${DE.id}&created_at=gte.${INICIO}&created_at=lt.${FIM}` +
      '&order=ticket_number.asc',
    { headers }
  );

  console.log(`${alvos.length} chamados de ${DE.nome} em 27/09.`);
  if (alvos.length === 0) return;

  const plano = alvos.map((t, i) => ({ ...t, novo: PARA[i % PARA.length] }));
  for (const p of PARA) {
    console.log(`  ${p.nome}: ${plano.filter((t) => t.novo.id === p.id).length}`);
  }

  if (!aplicar) {
    console.log('\n(simulacao - rode com --aplicar para gravar)');
    for (const t of plano.slice(0, 6)) console.log(`  #${t.ticket_number} -> ${t.novo.nome}`);
    console.log(`  ... e mais ${Math.max(0, plano.length - 6)}`);
    return;
  }

  const pastaBackup = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(pastaBackup, { recursive: true });
  const arquivo = path.join(pastaBackup, `chamados-27-09-responsavel-anterior.json`);
  fs.writeFileSync(
    arquivo,
    JSON.stringify(
      {
        gerado_em: new Date().toISOString(),
        de: DE,
        para: PARA,
        janela: { inicio: INICIO, fim: FIM },
        chamados: alvos.map((t) => ({ id: t.id, ticket_number: t.ticket_number, assigned_to: t.assigned_to })),
      },
      null,
      2
    )
  );
  console.log(`\nbackup: ${arquivo}`);

  let ok = 0;
  const falhas = [];
  for (const t of plano) {
    try {
      await client.patch(
        `/rest/v1/tickets?id=eq.${t.id}`,
        { assigned_to: t.novo.id },
        { headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' } }
      );
      ok += 1;
      console.log(`  #${t.ticket_number} -> ${t.novo.nome}`);
    } catch (err) {
      const erro = err.response?.data ?? err.message;
      falhas.push({ ticket_number: t.ticket_number, erro });
      console.error(`  #${t.ticket_number} FALHOU`, erro);
    }
  }

  console.log(`\n${ok} de ${plano.length} atualizados.`);
  if (falhas.length) console.log(`${falhas.length} falharam - o backup mantem o responsavel original.`);
})().catch((e) => {
  console.error('ERRO', e.response?.status, JSON.stringify(e.response?.data ?? e.message).slice(0, 300));
  process.exit(1);
});
