const { sendText, listChats } = require('../waha/wahaClient');
const { getSessionHealth } = require('../waha/sessionWatchdog');
const { selecionarGrupos } = require('../waha/selecionarGrupos');
const mensagens = require('./mensagens.json');

/**
 * ABERTURA E ENCERRAMENTO DO PLANTAO.
 *
 * Porte dos dois scripts que o time rodava na mao (enviar_tudo_10h.py e
 * encerramento_plantao.py). Os textos vieram dos arquivos sem uma virgula de
 * diferenca - estao em mensagens.json, que e so dado. O que muda e o disparo:
 * em vez de terminal e um endpoint antigo, vai pelo mesmo caminho do resto do
 * painel (WAHA + checagem de sessao), com o texto a vista antes de sair.
 */

// O script alterna a dupla a cada dia a partir de uma data em que se sabia quem
// estava escalado. Mantido igual - mudar a referencia troca a escala inteira.
const DATA_REFERENCIA = Date.UTC(2026, 7, 1); // 01/08/2026: Larissa e Gustavo
const DUPLAS = ['Larissa Castro e Gustavo Pereira', 'Brayan Rodrigues, Kauã Larsson'];

// O script espera de 6 a 12s entre mensagens. Aqui a abertura sao 40 envios:
// no ritmo original a chamada levaria uns 6 minutos presa no navegador. 3 a 6s
// e o meio termo - continua irregular (disparo ritmado e o que o WhatsApp le
// como robo) e fecha a abertura em ~3 minutos.
const DELAY_MIN_MS = 3000;
const DELAY_MAX_MS = 6000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Dia corrido desde a referencia, no fuso de Brasilia. */
function diasDesdeReferencia(agora = new Date()) {
  const brasilia = new Date(agora.getTime() - 3 * 3600 * 1000);
  const hoje = Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate());
  return Math.floor((hoje - DATA_REFERENCIA) / 86400000);
}

/** A dupla de plantao de hoje, pela mesma alternancia do script. */
function responsaveisDoDia(agora = new Date()) {
  const dias = diasDesdeReferencia(agora);
  return DUPLAS[((dias % DUPLAS.length) + DUPLAS.length) % DUPLAS.length];
}

/**
 * Qual das variacoes de texto sai hoje.
 *
 * Existem 3 ou 4 versoes de cada mensagem justamente pra nao chegar a mesma
 * frase todo dia no grupo. O script roda `dias % quantidade`; manter a mesma
 * conta faz o painel abrir ja com o texto que sairia hoje.
 */
function indiceDoDia(total, agora = new Date()) {
  const dias = diasDesdeReferencia(agora);
  return ((dias % total) + total) % total;
}

function aplicarResponsaveis(texto, responsaveis) {
  return texto.replace(/\{responsaveis\}/g, responsaveis);
}

let cacheNomes = null;
let cacheNomesAt = 0;
const CACHE_NOMES_MS = 10 * 60 * 1000;

/** Nome legivel de cada grupo, pra ninguem disparar olhando so pro id. */
async function nomesDosGrupos() {
  if (cacheNomes && Date.now() - cacheNomesAt < CACHE_NOMES_MS) return cacheNomes;

  const chats = await listChats().catch(() => []);
  cacheNomes = new Map(chats.map((c) => [c.id, c.name]));
  cacheNomesAt = Date.now();
  return cacheNomes;
}

async function rotular(ids) {
  const nomes = await nomesDosGrupos();
  return ids.map((id) => ({ id, label: nomes.get(id) || id, conhecido: nomes.has(id) }));
}

/**
 * Os tres blocos da abertura, como no script das 10h: plantao do dia, contagem
 * de tablets e verificacao de rupturas.
 */
async function montarAbertura(agora = new Date()) {
  const responsaveis = responsaveisDoDia(agora);
  const { plantao, tablets, pausas } = mensagens.abertura;

  return {
    responsaveis,
    blocos: [
      {
        chave: 'plantao',
        titulo: 'Plantão do dia',
        opcoes: plantao.map((t) => aplicarResponsaveis(t, responsaveis)),
        escolhida: indiceDoDia(plantao.length, agora),
        grupos: await rotular(mensagens.grupos.plantao),
      },
      {
        chave: 'tablets',
        titulo: 'Contagem de tablets',
        opcoes: tablets,
        escolhida: indiceDoDia(tablets.length, agora),
        grupos: await rotular(mensagens.grupos.tablets),
      },
      {
        chave: 'pausas',
        titulo: 'Rupturas e pausas',
        opcoes: pausas,
        escolhida: indiceDoDia(pausas.length, agora),
        // No script `grupos_pausas = grupos_plantao`: mesma lista, de proposito.
        grupos: await rotular(mensagens.grupos.plantao),
      },
    ],
  };
}

/** O bloco unico do encerramento das 22h. */
async function montarEncerramento(agora = new Date()) {
  return {
    responsaveis: responsaveisDoDia(agora),
    blocos: [
      {
        chave: 'encerramento',
        titulo: 'Encerramento do plantão',
        opcoes: mensagens.encerramento,
        escolhida: indiceDoDia(mensagens.encerramento.length, agora),
        grupos: await rotular(mensagens.grupos.plantao),
      },
    ],
  };
}

/** Lista de grupos valida para um bloco, pelo nome do bloco. */
function gruposDoBloco(chave) {
  return chave === 'tablets' ? mensagens.grupos.tablets : mensagens.grupos.plantao;
}

/**
 * Dispara os blocos escolhidos no painel.
 *
 * Cada bloco e um texto so, repetido nos grupos daquele bloco. Falha num grupo
 * nao para nada: grupo arquivado ou bot removido nao pode impedir que as outras
 * 14 lojas saibam que o plantao abriu.
 */
async function dispararBlocos(blocos) {
  if (!Array.isArray(blocos) || blocos.length === 0) {
    throw new Error('Selecione pelo menos uma mensagem para enviar.');
  }

  // Valida a selecao de TODOS os blocos antes de mandar a primeira mensagem:
  // errar no terceiro bloco depois de ja ter disparado os dois primeiros
  // deixaria o envio pela metade, sem desfazer. Vem antes da checagem de
  // sessao porque pedido invalido e pedido invalido, com WhatsApp no ar ou nao.
  const preparados = blocos.map((bloco) => {
    const texto = typeof bloco?.mensagem === 'string' ? bloco.mensagem.trim() : '';
    if (!texto) throw new Error(`A mensagem de "${bloco?.titulo ?? bloco?.chave}" esta vazia.`);

    const titulo = bloco.titulo ?? bloco.chave;
    const disponiveis = gruposDoBloco(bloco.chave).map((id) => ({ id }));
    const grupos = selecionarGrupos(disponiveis, bloco.grupos ?? null, `destinos de "${titulo}"`).map((g) => g.id);

    return { chave: bloco.chave, titulo, texto, grupos };
  });

  if (!getSessionHealth().healthy) {
    throw new Error('WhatsApp desconectado - as mensagens nao seriam entregues. Reconecte a sessao primeiro.');
  }

  const resultado = { total: 0, enviados: 0, porBloco: [], falhas: [] };
  const nomes = await nomesDosGrupos();

  for (const bloco of preparados) {
    const { texto, grupos } = bloco;
    const resumo = { chave: bloco.chave, titulo: bloco.titulo, total: grupos.length, enviados: 0 };

    for (let i = 0; i < grupos.length; i += 1) {
      const id = grupos[i];
      const label = nomes.get(id) || id;
      resultado.total += 1;

      try {
        await sendText(id, texto);
        resumo.enviados += 1;
        resultado.enviados += 1;
        console.log(`[plantao:enviado] ${resumo.titulo} -> ${label}`);
      } catch (err) {
        const erro = err.response?.data ?? err.message;
        console.error(`[plantao:falha] ${resumo.titulo} -> ${label}`, erro);
        resultado.falhas.push({
          bloco: resumo.titulo,
          label,
          erro: typeof erro === 'string' ? erro : JSON.stringify(erro),
        });
      }

      const ultimo = bloco === preparados[preparados.length - 1] && i === grupos.length - 1;
      if (!ultimo) await sleep(DELAY_MIN_MS + Math.random() * (DELAY_MAX_MS - DELAY_MIN_MS));
    }

    resultado.porBloco.push(resumo);
  }

  return resultado;
}

module.exports = {
  montarAbertura,
  montarEncerramento,
  dispararBlocos,
  responsaveisDoDia,
  diasDesdeReferencia,
  indiceDoDia,
  DELAY_MIN_MS,
  DELAY_MAX_MS,
};
