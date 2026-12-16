const { groqJson } = require('../ai/groqJson');
const { shortlistReasons } = require('./shortlistReasons');

// Quantos candidatos o modelo ve. 30 foi medido: cobre 20/20 dos casos reais
// testados e mantem o prompt em ~300 tokens (contra ~2.700 mandando o catalogo
// inteiro) - ver shortlistReasons para o porque do recorte.
const SHORTLIST_SIZE = 30;
const RAW_TEXT_LIMIT = 400;

const SYSTEM_PROMPT = `Voce classifica chamados de suporte tecnico de uma rede de restaurantes/bares.
Recebe uma lista NUMERADA de motivos ja cadastrados no sistema e o relato de um funcionario.

Escolha o indice do motivo que melhor descreve o problema. Use o SENTIDO, nao a coincidencia de palavras:
"impressora fiscal nao imprime" e o mesmo problema que "Erro ao imprimir nota fiscal".

Responda SOMENTE com um JSON: {"index": <numero>, "confidence": "alta"|"media"|"baixa"}

Como calibrar a confianca:
- "alta": o motivo descreve exatamente esse problema.
- "media": o motivo e a categoria certa, ainda que menos especifica que o relato.
- "baixa": voce escolheu o "menos pior", mas nao descreve o problema de verdade.

Use index -1 APENAS se nenhum motivo da lista tiver qualquer relacao com o problema.
Preferir um motivo existente com confianca "media" e MELHOR do que -1: o -1 faz o sistema
cadastrar um motivo novo, e o catalogo ja esta poluido de motivos duplicados.
Motivos com o sufixo "(motivo automatico - revisar)" sao cadastros ruins gerados por erro -
so escolha um desses se nao houver nenhum outro que sirva.`;

/**
 * Escolhe, dentro dos motivos JA cadastrados, qual descreve melhor o problema.
 * Muito mais robusto que casar por sobreposicao de palavras (pega sinonimos e
 * parafraseamento), e agora tambem devolve a confianca - quem chama usa isso pra
 * decidir entre reaproveitar um motivo existente ou deixar para triagem manual
 * (ver ticketService.resolveReasonId).
 *
 * Lanca em caso de erro de rede/API - o chamador deve tratar (ex.: fallback pro
 * matching por regex).
 */
async function matchReasonWithAI(description, reasons, rawText) {
  if (!Array.isArray(reasons) || reasons.length === 0) return null;

  const candidates = shortlistReasons(description, reasons, SHORTLIST_SIZE);
  const list = candidates.map((r, i) => `${i}: ${r.title}`).join('\n');

  // O resumo da IA as vezes perde detalhe que o texto original tem ("no tablet",
  // "no ifood"), e e justamente esse detalhe que separa dois motivos parecidos.
  const original =
    rawText && rawText.trim() && rawText.trim() !== description.trim()
      ? `\n\nMensagem original (contexto): ${rawText.trim().slice(0, RAW_TEXT_LIMIT)}`
      : '';

  const parsed = await groqJson({
    system: SYSTEM_PROMPT,
    user: `Lista de motivos:\n${list}\n\nProblema relatado: ${description}${original}`,
    label: 'reasons:ia',
  });

  const index = Number(parsed.index);
  if (!Number.isInteger(index) || index < 0 || index >= candidates.length) {
    return null;
  }

  const confidence = String(parsed.confidence ?? 'media').toLowerCase();
  return { ...candidates[index], confidence };
}

module.exports = { matchReasonWithAI };
