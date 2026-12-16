const fs = require('fs');
const path = require('path');
const config = require('../config');

const STATE_FILE = path.join(config.dataDir, 'state.json');

// Quem pode ser marcado como responsavel ao finalizar chamados. O time definiu
// 1 no minimo (senao nao ha pra quem atribuir) e 2 no maximo (a ideia e dividir
// entre a dupla de plantao, nao espalhar pra todo mundo).
const MIN_RESPONSAVEIS = 1;
const MAX_RESPONSAVEIS = 2;

function sanitizeResponsaveis(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id) => typeof id === 'string' && id.trim()))].slice(0, MAX_RESPONSAVEIS);
}

// Lembrete de contagem de tablets editado no painel. Guardado porque quem
// dispara ajusta o texto uma vez (horario do turno, nome de quem esta de
// plantao) e quer o mesmo texto de volta no dia seguinte, sem reescrever.
const MAX_LEMBRETE = 4000;

function sanitizeLembrete(value) {
  if (typeof value !== 'string') return null;
  const texto = value.trim();
  if (!texto) return null;
  return texto.slice(0, MAX_LEMBRETE);
}

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      chamados: parsed.chamados !== false,
      pausas: parsed.pausas !== false,
      responsaveis: sanitizeResponsaveis(parsed.responsaveis),
      lembreteTablets: sanitizeLembrete(parsed.lembreteTablets),
    };
  } catch {
    return { chamados: true, pausas: true, responsaveis: [], lembreteTablets: null };
  }
}

let state = loadState();

function persist() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function getState() {
  return state;
}

function isChamadosEnabled() {
  return state.chamados;
}

function isPausasEnabled() {
  return state.pausas;
}

function setChamadosEnabled(enabled) {
  state = { ...state, chamados: Boolean(enabled) };
  persist();
  return state;
}

function setPausasEnabled(enabled) {
  state = { ...state, pausas: Boolean(enabled) };
  persist();
  return state;
}

function getResponsaveis() {
  return state.responsaveis;
}

/**
 * Guarda a dupla (ou o unico) responsavel escolhido no painel. Lanca com
 * mensagem legivel quando a quantidade sai da regra - a mesma validacao existe
 * no front, mas quem confia so no front confia em nada.
 */
function setResponsaveis(ids) {
  const limpos = sanitizeResponsaveis(ids);

  if (limpos.length < MIN_RESPONSAVEIS) {
    throw new Error(`Selecione pelo menos ${MIN_RESPONSAVEIS} responsavel.`);
  }
  if (!Array.isArray(ids) || new Set(ids).size > MAX_RESPONSAVEIS) {
    throw new Error(`Selecione no maximo ${MAX_RESPONSAVEIS} responsaveis.`);
  }

  state = { ...state, responsaveis: limpos };
  persist();
  return state;
}

/** Texto do lembrete de contagem salvo no painel, ou null se nunca editado. */
function getLembreteTablets() {
  return state.lembreteTablets;
}

function setLembreteTablets(texto) {
  const limpo = sanitizeLembrete(texto);
  if (!limpo) throw new Error('O lembrete nao pode ficar vazio.');

  state = { ...state, lembreteTablets: limpo };
  persist();
  return state;
}

module.exports = {
  getState,
  isChamadosEnabled,
  isPausasEnabled,
  setChamadosEnabled,
  setPausasEnabled,
  getResponsaveis,
  setResponsaveis,
  getLembreteTablets,
  setLembreteTablets,
  MIN_RESPONSAVEIS,
  MAX_RESPONSAVEIS,
};
