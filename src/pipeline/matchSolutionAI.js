const { groqJson } = require('../ai/groqJson');
const { shortlistReasons } = require('./shortlistReasons');

// Quantas solucoes o modelo ve. A lista e curta de proposito: o prompt fica em
// ~450 tokens contra ~1.400 mandando o catalogo de 205 solucoes, e o tier
// gratuito da Groq da 8.000 tokens/MINUTO - fechar 40 chamados em lote com o
// catalogo inteiro estouraria o limite no quinto chamado.
const DO_HISTORICO = 8;
const POR_SEMELHANCA = 10;

const CONTEXTO_LIMIT = 400;

const SYSTEM_PROMPT = `Voce classifica o fechamento de chamados de suporte tecnico de uma rede de restaurantes/bares.
Recebe uma lista NUMERADA de solucoes ja cadastradas no sistema e o contexto de um chamado que esta sendo finalizado.
As primeiras da lista sao as que o time mais usou nesse mesmo motivo.

Escolha o indice da solucao que corresponde a acao que resolve esse chamado. Use o SENTIDO, nao a coincidencia de palavras: pro chamado "coxinha nao sai no KDS 2" a solucao e "ajuste de local de producao dos produtos", que nao tem nenhuma palavra em comum com o chamado.

Responda SOMENTE com um JSON valido, sem nenhum texto antes ou depois: {"index": <numero>, "confidence": "alta"|"media"|"baixa"}

Como calibrar a confianca:
- "alta": e claramente a acao que resolve esse chamado.
- "media": e a categoria certa da acao, ainda que menos especifica que o relato.
- "baixa": voce escolheu o "menos pior".

Use index -1 quando nenhuma solucao da lista servir, ou quando o chamado nao deixar claro o que precisou ser feito. Nesse caso a caixinha fica EM BRANCO pro time escolher na mao - o que e melhor do que um chute.`;

/**
 * Monta a lista de candidatos que a IA vai ver: primeiro as solucoes que o time
 * mais usou NESSE motivo (historico real), depois as mais parecidas com o texto
 * do chamado, sem repetir.
 *
 * A ordem importa: o prompt diz que as primeiras sao as mais usadas no motivo,
 * e e isso que puxa a escolha pro que o time faz de verdade.
 */
function buildCandidates({ solutions, historico, contexto }) {
  const escolhidos = [];
  const vistos = new Set();

  for (const s of (historico ?? []).slice(0, DO_HISTORICO)) {
    if (vistos.has(s.id)) continue;
    vistos.add(s.id);
    escolhidos.push({ id: s.id, title: s.title });
  }

  const restante = (solutions ?? []).filter((s) => !vistos.has(s.id));
  for (const s of shortlistReasons(contexto, restante, POR_SEMELHANCA).slice(0, POR_SEMELHANCA)) {
    if (vistos.has(s.id)) continue;
    vistos.add(s.id);
    escolhidos.push({ id: s.id, title: s.title });
  }

  return escolhidos;
}

/**
 * Escolhe, dentro das solucoes JA cadastradas, qual vai na "caixinha Solucao" de
 * um chamado que esta sendo finalizado. So escolhe - nao escreve descritivo
 * nenhum: texto de solucao inventado a partir do pedido da loja erra feio, e o
 * campo em branco (1.015 dos chamados finalizados estao assim) e um estado
 * normal e honesto.
 *
 * `nota` e a anotacao que alguem do time deixou no chamado - quando existe, e a
 * melhor pista do que foi feito de verdade. `pedido` e a mensagem crua da loja.
 *
 * Lanca em erro de rede/API/JSON - quem chama decide o fallback (ver
 * ticketing/solutionPicker).
 */
async function matchSolutionWithAI({ titulo, motivo, pedido, nota, solutions, historico }) {
  const contexto = [titulo, nota].filter(Boolean).join(' ');
  const candidates = buildCandidates({ solutions, historico, contexto });
  if (candidates.length === 0) return null;

  const list = candidates.map((s, i) => `${i}: ${s.title}`).join('\n');

  const linhas = [`Lista de solucoes:\n${list}`, '', `Chamado: ${titulo}`];
  if (motivo) linhas.push(`Motivo classificado: ${motivo}`);
  if (nota) linhas.push(`Anotacao de quem atendeu: ${nota.slice(0, CONTEXTO_LIMIT)}`);
  if (pedido) linhas.push(`Pedido original da loja: ${pedido.slice(0, CONTEXTO_LIMIT)}`);

  const parsed = await groqJson({
    system: SYSTEM_PROMPT,
    user: linhas.join('\n'),
    label: 'solucao:ia',
    // Fechamento em lote de 40+ chamados pode estourar os 8k tokens/minuto do
    // tier gratuito. Aqui vale esperar a janela abrir e insistir mais: ninguem
    // acompanha chamado por chamado, e o preco de desistir e a caixinha vazia.
    maxWaitMs: 30000,
    maxRounds: 4,
  });

  const index = Number(parsed.index);
  if (!Number.isInteger(index) || index < 0 || index >= candidates.length) return null;

  return {
    ...candidates[index],
    confidence: String(parsed.confidence ?? 'media').toLowerCase(),
  };
}

module.exports = { matchSolutionWithAI };
