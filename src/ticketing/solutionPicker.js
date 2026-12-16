const { getSolutions, getSolutionsByReason, findByTitle } = require('./solutionsCache');
const { getReasons } = require('./reasonsCache');
const { matchSolutionWithAI } = require('../pipeline/matchSolutionAI');

// O titulo do chamado sai de ticketService.buildTitle como "<Label> - <texto>".
const PREFIXO_TIPO = /^\s*(suporte|pausa|despausa)\s*-\s*/i;

// Marcas de que o texto em `observations` e a MENSAGEM DA LOJA copiada crua
// (o chamado foi aberto pela automacao) e nao a anotacao de quem atendeu:
// a mencao ao bot e obrigatoria pro chamado ser aberto, e o rodape de
// integracao e colocado pelo proprio sistema de chamados.
const MENCAO = /@\d{10,20}/;
const RODAPE_INTEGRACAO = /\[Integra[çc][ãa]o externa/i;

// Pausa e despausa nao passam pela IA: quem executou a acao foi a propria
// automacao, entao a solucao e sempre a mesma.
const SOLUCAO_PAUSA = 'Bloqueio/desbloqueio de item realizado';

// Grupos "CP/NZ" atendem 2 lojas, entao o MESMO problema abre 2 chamados
// identicos - e fechar em lote resolveria a solucao duas vezes, gastando o dobro
// do orcamento de tokens/minuto da Groq. Mesma ideia (e mesma janela curta) do
// memo de motivos em ticketService.
const MEMO_MS = 60 * 1000;
const memo = new Map();

function memoGet(key) {
  const hit = memo.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > MEMO_MS) {
    memo.delete(key);
    return undefined;
  }
  return hit.value;
}

function memoSet(key, value) {
  memo.set(key, { value, at: Date.now() });
  if (memo.size > 500) {
    for (const [k, v] of memo) {
      if (Date.now() - v.at > MEMO_MS) memo.delete(k);
    }
  }
}

function tipoDoChamado(description = '') {
  const encontrado = PREFIXO_TIPO.exec(description);
  if (!encontrado) return 'SUPORTE'; // chamado aberto na mao pelo time
  const label = encontrado[1].toLowerCase();
  if (label === 'pausa') return 'PAUSA_MATERIAL';
  if (label === 'despausa') return 'DESPAUSA_MATERIAL';
  return 'SUPORTE';
}

/** O titulo sem o "Suporte - " / "Pausa - " na frente. */
function tituloLimpo(description = '') {
  return description.replace(PREFIXO_TIPO, '').trim();
}

/**
 * Separa o que esta em `observations` nas duas coisas MUITO diferentes que
 * podem estar la:
 *
 * - `pedido`: a mensagem da loja, copiada crua quando a automacao abriu o
 *   chamado. Serve de contexto pra escolher a solucao e NADA MAIS - era
 *   exatamente ela que o fechamento vinha colando de volta no campo de solucao.
 * - `nota`: a anotacao de quem atendeu. Melhor pista do que foi feito de
 *   verdade, e trabalho de gente que o fechamento em lote nao pode apagar.
 */
function separarObservacao(observations) {
  const texto = (observations ?? '').trim();
  if (!texto) return { pedido: null, nota: null };
  if (MENCAO.test(texto) || RODAPE_INTEGRACAO.test(texto)) return { pedido: texto, nota: null };
  return { pedido: null, nota: texto };
}

async function tituloDoMotivo(reasonId) {
  if (!reasonId) return null;
  const reasons = await getReasons().catch(() => []);
  return reasons.find((r) => r.id === reasonId)?.title ?? null;
}

/**
 * Escolhe qual solucao JA CADASTRADA vai na "caixinha Solucao" do chamado que
 * esta sendo finalizado, a partir do contexto dele (titulo, motivo, pedido da
 * loja e anotacao de quem atendeu).
 *
 * O descritivo da solucao NAO e preenchido aqui, de proposito: texto escrito a
 * partir do pedido da loja seria um chute sobre o que o time fez, e chute em
 * campo que a diretoria le sai caro. Sem candidato bom, a caixinha fica em
 * branco - e o estado de 1.015 dos chamados ja finalizados.
 *
 * Nunca lanca: fechar o chamado importa mais que a caixinha estar preenchida.
 */
async function pickSolution(ticket) {
  const memoKey = `${ticket.reason_id ?? ''}|${ticket.description ?? ''}|${ticket.observations ?? ''}`;
  const memoizado = memoGet(memoKey);
  if (memoizado !== undefined) return memoizado;

  const escolha = await escolherSolucao(ticket);
  memoSet(memoKey, escolha);
  return escolha;
}

async function escolherSolucao(ticket) {
  const tipo = tipoDoChamado(ticket.description);
  const titulo = tituloLimpo(ticket.description);

  const solutions = await getSolutions().catch((err) => {
    console.error('[solucao:catalogo-erro]', err.response?.data ?? err.message);
    return [];
  });
  if (solutions.length === 0) return { solutionId: null, origem: 'sem-catalogo' };

  if (tipo === 'PAUSA_MATERIAL' || tipo === 'DESPAUSA_MATERIAL') {
    return { solutionId: findByTitle(solutions, SOLUCAO_PAUSA)?.id ?? null, origem: 'fixa' };
  }

  const { pedido, nota } = separarObservacao(ticket.observations);
  const [motivo, porMotivo] = await Promise.all([
    tituloDoMotivo(ticket.reason_id),
    getSolutionsByReason().catch((err) => {
      console.error('[solucao:historico-erro]', err.response?.data ?? err.message);
      return new Map();
    }),
  ]);

  let escolha = null;
  try {
    escolha = await matchSolutionWithAI({
      titulo,
      motivo,
      pedido,
      nota,
      solutions,
      historico: porMotivo.get(ticket.reason_id) ?? [],
    });
  } catch (err) {
    console.error('[solucao:ia-erro]', err.response?.data ?? err.message);
  }

  if (!escolha) {
    console.warn(`[solucao:em-branco] "${titulo}" - nenhuma solucao do catalogo serviu (escolha manual)`);
    return { solutionId: null, origem: 'em-branco' };
  }

  if (escolha.confidence === 'baixa') {
    console.warn(`[solucao:confianca-baixa] "${titulo}" -> "${escolha.title}" (usando mesmo assim)`);
  }

  return { solutionId: escolha.id, origem: 'ia', titulo: escolha.title };
}

module.exports = { pickSolution, tipoDoChamado, tituloLimpo, separarObservacao };
