const axios = require('axios');
const config = require('../config');

const client = axios.create({
  baseURL: 'https://api.groq.com/openai/v1',
  timeout: config.groq.timeoutMs,
});

// Quantas vezes percorrer a lista de modelos. 2 = uma passada, uma espera, outra
// passada.
const MAX_ROUNDS = 2;
// O tier gratuito da Groq da 8k tokens/minuto. Nao vale a pena segurar a
// mensagem por muito tempo esperando a janela abrir - se passar disso, e melhor
// cair no fallback local do que deixar o pedido do grupo pendurado.
//
// Esse teto vale pro caminho do WhatsApp, onde tem gente no grupo esperando
// resposta. Quem roda em lote (o fechamento de chamados no painel) passa um
// `maxWaitMs` maior: ali ninguem esta olhando chamado por chamado, e esperar a
// janela abrir e melhor do que fechar o chamado com o texto generico.
const MAX_RETRY_WAIT_MS = 12000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRateLimit(err) {
  return err.response?.status === 429;
}

/**
 * Quanto esperar antes de tentar de novo. A Groq manda o tempo exato tanto no
 * header `retry-after` quanto no texto do erro ("try again in 5.42s") - o
 * segundo e mais preciso quando o header vem arredondado pra 1s.
 */
function retryDelayMs(err) {
  const fromMessage = /try again in ([\d.]+)s/i.exec(err.response?.data?.error?.message ?? '');
  if (fromMessage) return Math.ceil(Number(fromMessage[1]) * 1000) + 250;

  const header = Number(err.response?.headers?.['retry-after']);
  if (Number.isFinite(header)) return header * 1000 + 250;

  return 1500;
}

/**
 * Uma chamada de "responda em JSON" na Groq, com as duas defesas que a
 * automacao precisa pra nao cair no fallback local a cada esbarrao:
 *
 * 1. RATE LIMIT (429): o tier gratuito da 8k tokens/minuto e a Groq informa
 *    exatamente quantos segundos faltam. Antes, um 429 derrubava a
 *    interpretacao da mensagem inteira - e no caminho dos chamados isso fazia o
 *    sistema CRIAR um motivo novo em vez de usar um existente, entupindo o
 *    catalogo de "(motivo automatico - revisar)".
 * 2. MODELO INDISPONIVEL: a Groq aposenta modelos sem aviso, entao tenta o
 *    reserva antes de desistir.
 *
 * Lanca o ultimo erro se nada funcionar - o chamador decide o fallback.
 */
async function callOnce(model, system, user) {
  const response = await client.post(
    '/chat/completions',
    {
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    },
    { headers: { Authorization: `Bearer ${config.groq.apiKey}` } }
  );

  const textOut = response.data?.choices?.[0]?.message?.content;
  if (!textOut) throw new Error('Resposta da Groq sem conteudo');

  return JSON.parse(textOut);
}

async function groqJson({ system, user, label = 'ia', maxWaitMs = MAX_RETRY_WAIT_MS, maxRounds = MAX_ROUNDS }) {
  const models = [...new Set([config.groq.model, config.groq.fallbackModel].filter(Boolean))];
  if (models.length === 0) throw new Error('Nenhum modelo Groq configurado');

  let lastError;

  for (let round = 1; round <= maxRounds; round += 1) {
    let shortestWait = Infinity;

    for (const model of models) {
      try {
        return await callOnce(model, system, user);
      } catch (err) {
        lastError = err;

        // O limite de tokens/minuto e POR MODELO, entao trocar de modelo custa
        // zero e resolve na hora - dormir e o ultimo recurso.
        if (isRateLimit(err)) {
          shortestWait = Math.min(shortestWait, retryDelayMs(err));
          console.warn(`[${label}:rate-limit] modelo=${model} no limite - tentando o proximo`);
          continue;
        }

        console.error(`[${label}:erro] modelo="${model}"`, err.response?.data ?? err.message);
      }
    }

    // Todos os modelos estao no limite ao mesmo tempo: vale esperar a janela
    // abrir, desde que seja rapido.
    const podeEsperar = round < maxRounds && Number.isFinite(shortestWait) && shortestWait <= maxWaitMs;
    if (!podeEsperar) break;

    console.warn(`[${label}:rate-limit] todos os modelos no limite - aguardando ${shortestWait}ms`);
    await sleep(shortestWait);
  }

  throw lastError;
}

/**
 * Confere no boot se os modelos configurados existem na conta da Groq. Foi
 * exatamente esse cenario (modelo aposentado pela Groq) que deixou a automacao
 * rodando "sem IA" por dias sem ninguem perceber: o erro so aparecia no log de
 * cada mensagem, e no painel a mensagem virava um "no_match" qualquer.
 * Nunca derruba o boot - a IA e opcional por design.
 */
async function checkGroqModel() {
  if (!config.groq.apiKey) return;

  try {
    const { data } = await client.get('/models', {
      headers: { Authorization: `Bearer ${config.groq.apiKey}` },
    });
    const available = (data?.data ?? []).map((m) => m.id);
    const missing = [config.groq.model, config.groq.fallbackModel]
      .filter(Boolean)
      .filter((m) => !available.includes(m));

    if (missing.length > 0) {
      console.error(
        `[ia:modelo-indisponivel] ${missing.join(', ')} - nao existe(m) nesta conta da Groq. ` +
          `A interpretacao por IA vai falhar e cair no regex (1 acao por mensagem). ` +
          `Modelos disponiveis: ${available.join(', ')}`
      );
      return;
    }

    console.log(`[ia:ok] modelo "${config.groq.model}" disponivel (reserva: "${config.groq.fallbackModel}")`);
  } catch (err) {
    console.warn('[ia:checagem-falhou]', err.response?.data ?? err.message);
  }
}

module.exports = { groqJson, checkGroqModel };
