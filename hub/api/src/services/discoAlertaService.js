const config = require('../config');
const sentinela = require('../sentinela/client');
const waha = require('../waha/client');
const { many, query, one } = require('../db/pool');

/**
 * Avisa o grupo de INFRA/TI quando uma unidade de armazenamento enche.
 *
 * POR QUE LER AS METRICAS E NAO OS EVENTOS DO SENTINELA
 * -----------------------------------------------------
 * O Sentinela ja tem uma regra "Disco com menos de 10% livre", ativa, e um
 * avaliador a correr. Consumir os eventos dele seria o caminho obvio - e foi
 * o primeiro que tentei. Mas a tabela `events` nunca recebeu UM evento de
 * disco: os mil eventos mais recentes tem `metric` nulo, todos de maquina
 * offline. A regra existe e nada a avalia.
 *
 * Esperar por um evento que nunca chega seria um alerta que nunca dispara, e
 * ninguem daria por isso - que e exatamente o problema que isto vem resolver.
 * Por isso a condicao e avaliada aqui, a partir da leitura mais recente de
 * cada disco.
 *
 * Se um dia o avaliador deles passar a gerar `disk_low`, trocar a origem e
 * mudar `apurar()` - o resto (silencio, recuperacao, envio) fica igual.
 */

function ligado() {
  const s = config.sentinela;
  return Boolean(s.url && s.anonKey && s.email && s.senha && s.grupo);
}

/** Um disco "cheio" para efeito de aviso. */
function estaCheio(disco) {
  if (disco.free_pct === null || disco.free_pct === undefined) return false;
  // Volume minusculo (EFI, particao de recuperacao) vive sempre perto do
  // limite e nunca e accionavel - avisar sobre ele so ensina a ignorar o aviso.
  if (Number(disco.total_gb ?? 0) < config.sentinela.minimoGb) return false;
  return Number(disco.free_pct) < config.sentinela.limitePct;
}

function barra(pct) {
  const cheio = Math.round((100 - pct) / 10);
  return `${'█'.repeat(Math.max(0, Math.min(10, cheio)))}${'░'.repeat(Math.max(0, 10 - cheio))}`;
}

/**
 * A LOJA vem primeiro, e em negrito: e o unico dado que diz onde ir.
 *
 * O hostname sozinho nao serve - "SRV-COLIBRI" sao QUATRO servidores, em
 * quatro lojas diferentes. Quem recebia o aviso tinha de adivinhar em qual
 * mexer. O hostname fica na linha de baixo, junto do apelido da maquina,
 * porque ainda e util para quem vai acessar por VPN.
 */
function linhaDoDisco(d) {
  const pct = Number(d.free_pct);
  const rotulo = d.volume_label ? ` (${d.volume_label})` : '';
  const maquina = [d.label, d.hostname].filter(Boolean).join(' · ') || d.machine_id;
  return (
    (d.site ? `*${d.site}* — ${d.drive}${rotulo}\n${maquina}\n` : `*${maquina}* — ${d.drive}${rotulo}\n`) +
    `${barra(pct)} ${(100 - pct).toFixed(1)}% usado\n` +
    `Livre: ${Number(d.free_gb).toFixed(1)} GB de ${Number(d.total_gb).toFixed(1)} GB`
  );
}

/**
 * Que dia e que horas sao para quem vai LER o relatorio.
 *
 * O container corre em UTC; a equipa esta em Brasilia. Sem converter, um
 * relatorio das 8h sairia as 5h da manha - e o "uma vez por dia" viraria
 * duas mensagens no mesmo dia util sempre que a data virasse a meio.
 */
function agoraLocal() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.sentinela.fuso,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

/** O estado da frota agora, com os nomes das maquinas resolvidos. */
async function apurar() {
  const [discos, nomes] = await Promise.all([
    sentinela.discosAtuais(),
    sentinela.nomesDasMaquinas(),
  ]);

  const comNome = discos.map((d) => {
    const m = nomes.get(d.machine_id) ?? {};
    return { ...d, hostname: m.hostname ?? null, label: m.label ?? null, site: m.site ?? null };
  });
  const cheios = comNome.filter(estaCheio);

  const abertos = await many(
    'SELECT machine_id, drive, hostname FROM disk_alerts WHERE resolvido_em IS NULL'
  );
  const chavesCheias = new Set(cheios.map((d) => `${d.machine_id}|${d.drive}`));

  // Estava em aviso aberto e agora tem espaco: alguem limpou, e isso vale
  // ser dito - senao o grupo nunca sabe se o problema foi resolvido.
  // A loja vem do Sentinela, nao de `disk_alerts`: a tabela so guarda o
  // hostname, e so ele nao diz em que loja a maquina esta.
  const normalizados = abertos
    .filter((a) => !chavesCheias.has(`${a.machine_id}|${a.drive}`))
    .map((a) => {
      const m = nomes.get(a.machine_id) ?? {};
      return {
        ...a,
        label: m.label ?? null,
        site: m.site ?? null,
        atual: comNome.find((d) => d.machine_id === a.machine_id && d.drive === a.drive) ?? null,
      };
    });

  return { cheios, normalizados };
}

async function enviar(texto) {
  await waha.sendText(config.sentinela.grupo, texto);
}

/** Monta o relatorio do dia, ou null quando nao ha nada que mereca mensagem. */
function montarRelatorio({ cheios, normalizados }) {
  if (!cheios.length && !normalizados.length) return null;

  const partes = [];
  if (cheios.length) {
    partes.push(
      `🔴 *${cheios.length === 1 ? 'DISCO CHEIO' : `${cheios.length} DISCOS CHEIOS`}*\n\n` +
        [...cheios].sort((a, b) => a.free_pct - b.free_pct).map(linhaDoDisco).join('\n\n')
    );
  }
  if (normalizados.length) {
    partes.push(
      '🟢 *Normalizado desde ontem*\n' +
        normalizados
          .map((n) => {
            const quem = n.site
              ? `*${n.site}* (${[n.label, n.hostname].filter(Boolean).join(' · ')})`
              : `*${n.hostname ?? n.machine_id}*`;
            return n.atual
              ? `${quem} — ${n.drive}: ${Number(n.atual.free_pct).toFixed(1)}% livre`
              : `${quem} — ${n.drive}: voltou ao normal`;
          })
          .join('\n')
    );
  }
  partes.push(`_Abaixo de ${config.sentinela.limitePct}% livre. Monitoramento Caju._`);
  return partes.join('\n\n');
}

let aCorrer = false;

/**
 * Uma ronda. Envia NO MAXIMO uma mensagem por dia.
 *
 * `forcar` ignora a hora marcada, mas NAO o limite diario - serve para testar
 * sem esperar pela manha, e nao para furar o combinado de uma mensagem por
 * dia. Quem quiser so ver o estado usa `situacao()`, que nao envia nada.
 */
async function verificar({ forcar = false } = {}) {
  if (!ligado()) return { estado: 'desligado' };
  if (aCorrer) return { estado: 'ja-a-correr' };

  const { dia, hora } = agoraLocal();
  if (!forcar && hora < config.sentinela.horaRelatorio) {
    return { estado: 'ainda-nao-e-hora', hora, horaRelatorio: config.sentinela.horaRelatorio };
  }

  aCorrer = true;
  // Depois de a mensagem sair nao ha como a retirar - e e por isso que a
  // reserva do dia so pode ser desfeita ANTES deste ponto virar true.
  let jaEnviou = false;
  try {
    // Reserva o dia ANTES de apurar: se duas rondas entrarem juntas, so uma
    // insere a linha e so essa envia. O banco decide, nao a sorte.
    const reserva = await query(
      'INSERT INTO disk_report (dia) VALUES ($1) ON CONFLICT (dia) DO NOTHING RETURNING dia',
      [dia]
    );
    if (reserva.rowCount === 0) return { estado: 'ja-enviado-hoje', dia };

    const { cheios, normalizados } = await apurar();
    const texto = montarRelatorio({ cheios, normalizados });

    if (!texto) {
      // Dia sem nada a dizer e dia sem mensagem. A linha fica gravada na
      // mesma, com zero discos - assim nao se volta a apurar de hora a hora.
      console.log('[disco] nada a relatar hoje');
      return { estado: 'nada-a-relatar', dia };
    }

    await enviar(texto);
    jaEnviou = true;
    await query('UPDATE disk_report SET discos = $2 WHERE dia = $1', [dia, cheios.length]);

    for (const d of cheios) {
      await query(
        `INSERT INTO disk_alerts (machine_id, drive, hostname, free_pct, avisado_em, resolvido_em)
         VALUES ($1, $2, $3, $4, now(), NULL)
         ON CONFLICT (machine_id, drive) DO UPDATE
           SET hostname = EXCLUDED.hostname, free_pct = EXCLUDED.free_pct,
               avisado_em = now(), resolvido_em = NULL`,
        [d.machine_id, d.drive, d.hostname, d.free_pct]
      );
    }
    for (const n of normalizados) {
      await query(
        'UPDATE disk_alerts SET resolvido_em = now() WHERE machine_id = $1 AND drive = $2',
        [n.machine_id, n.drive]
      );
    }

    console.log(
      `[disco] relatorio de ${dia}: ${cheios.length} cheio(s), ${normalizados.length} normalizado(s)`
    );
    return { estado: 'enviado', dia, cheios: cheios.length, normalizados: normalizados.length };
  } catch (err) {
    // Falhou ANTES de enviar: ninguem foi avisado, entao devolve-se o dia
    // para a proxima ronda tentar. Depois de enviar, nao - repetir aqui
    // mandaria a mesma mensagem duas vezes por causa de um erro de gravacao.
    if (!jaEnviou) {
      await query('DELETE FROM disk_report WHERE dia = $1', [dia]).catch(() => {});
    }
    // Nunca lanca para cima: o vigia e um extra e nao pode derrubar a API.
    console.error('[disco:falhou]', err.response?.data?.message ?? err.message);
    return { estado: 'erro', erro: err.message };
  } finally {
    aCorrer = false;
  }
}

/** Situacao atual, sem enviar nada - serve o endpoint de conferencia. */
async function situacao() {
  if (!ligado()) return { ligado: false };
  const { dia, hora } = agoraLocal();
  const hoje = await one('SELECT enviado_em, discos FROM disk_report WHERE dia = $1', [dia]);
  const { cheios } = await apurar();
  return {
    ligado: true,
    limitePct: config.sentinela.limitePct,
    grupo: config.sentinela.grupo,
    horaRelatorio: config.sentinela.horaRelatorio,
    horaAgora: hora,
    relatorioDeHoje: hoje
      ? { enviadoEm: hoje.enviado_em, discos: hoje.discos }
      : null,
    cheios: cheios.map((d) => ({
      maquina: d.hostname ?? d.machine_id,
      // A loja e o apelido vao separados para quem consome a API poder montar
      // a propria linha - o painel nao deve ter de desfazer uma string pronta.
      loja: d.site ?? null,
      apelido: d.label ?? null,
      unidade: d.drive,
      livrePct: Number(d.free_pct),
      livreGb: Number(d.free_gb),
      totalGb: Number(d.total_gb),
    })),
  };
}

function iniciar() {
  if (!ligado()) {
    console.log('[disco] vigia desligado (faltam variaveis SENTINELA_* no .env)');
    return;
  }
  console.log(
    `[disco] vigia ligado: 1 relatorio/dia as ${config.sentinela.horaRelatorio}h ` +
      `(${config.sentinela.fuso}), abaixo de ${config.sentinela.limitePct}% livre -> ${config.sentinela.grupo}`
  );
  verificar().catch(() => {});
  setInterval(() => verificar().catch(() => {}), config.sentinela.intervaloMinutos * 60_000).unref();
}

module.exports = { iniciar, verificar, situacao, ligado };
