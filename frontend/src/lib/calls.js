import { Inbox, CheckCircle2, AlertTriangle, EyeOff, Wrench, Pause, Play } from 'lucide-react';

export const IGNORED_STATUSES = ['no_mention', 'no_match', 'disabled', 'no_store_mapping'];
export const PAUSE_TYPES = ['PAUSA_MATERIAL', 'DESPAUSA_MATERIAL'];

// Chamados e pausas sao ligados/desligados de forma independente no backend, e
// uma mesma mensagem pode gerar os dois - por isso o painel separa por area
// antes de qualquer contagem, senao "chamados abertos" acabaria somando pausa.
export const AREAS = [
  { key: 'all', label: 'Todas', emoji: '📬' },
  { key: 'chamados', label: 'Chamados', emoji: '🔧' },
  { key: 'pausas', label: 'Pausas e despausas', emoji: '⏯️' },
];

export const STATUS_FILTERS = [
  { key: 'all', label: 'Todos', emoji: '📋' },
  { key: 'processed', label: 'Concluídas', emoji: '✅' },
  { key: 'error', label: 'Erros', emoji: '🚨' },
  { key: 'ignored', label: 'Ignoradas', emoji: '🙈' },
];

export function isInArea(call, area) {
  if (area === 'chamados') return call.type === 'SUPORTE';
  if (area === 'pausas') return PAUSE_TYPES.includes(call.type);
  return true;
}

export function matchesStatus(call, statusFilter) {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'ignored') return IGNORED_STATUSES.includes(call.status);
  return call.status === statusFilter;
}

/** Busca livre: remetente, telefone, texto da mensagem e numero do chamado. */
export function matchesQuery(call, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [call.requesterName, call.phone, call.rawText, call.reference, call.error]
    .filter(Boolean)
    .some((campo) => String(campo).toLowerCase().includes(q));
}

/**
 * Os 4 cards mudam conforme a area selecionada: em "Todas" mostram o placar
 * separado (chamado x pausa x despausa), e dentro de uma area mostram o funil
 * daquela area (recebidas -> concluidas -> erro -> ignorada).
 * `calls` aqui ja vem filtrado pela area.
 */
export function buildStats(calls, area) {
  const processedOf = (type) => calls.filter((c) => c.status === 'processed' && c.type === type).length;
  const errors = calls.filter((c) => c.status === 'error').length;
  const ignored = calls.filter((c) => IGNORED_STATUSES.includes(c.status)).length;

  if (area === 'chamados') {
    return [
      { label: 'Mensagens de suporte', value: calls.length, emoji: '📥', icon: Inbox, tone: 'slate' },
      { label: 'Chamados abertos', value: processedOf('SUPORTE'), emoji: '✅', icon: CheckCircle2, tone: 'emerald' },
      { label: 'Erros', value: errors, emoji: '🚨', icon: AlertTriangle, tone: 'red' },
      { label: 'Ignoradas', value: ignored, emoji: '🙈', icon: EyeOff, tone: 'amber' },
    ];
  }

  if (area === 'pausas') {
    return [
      { label: 'Pausas registradas', value: processedOf('PAUSA_MATERIAL'), emoji: '⏸️', icon: Pause, tone: 'orange' },
      { label: 'Despausas registradas', value: processedOf('DESPAUSA_MATERIAL'), emoji: '▶️', icon: Play, tone: 'teal' },
      { label: 'Erros', value: errors, emoji: '🚨', icon: AlertTriangle, tone: 'red' },
      { label: 'Ignoradas', value: ignored, emoji: '🙈', icon: EyeOff, tone: 'amber' },
    ];
  }

  return [
    { label: 'Chamados abertos', value: processedOf('SUPORTE'), emoji: '🔧', icon: Wrench, tone: 'blue' },
    { label: 'Pausas', value: processedOf('PAUSA_MATERIAL'), emoji: '⏸️', icon: Pause, tone: 'orange' },
    { label: 'Despausas', value: processedOf('DESPAUSA_MATERIAL'), emoji: '▶️', icon: Play, tone: 'teal' },
    { label: 'Erros', value: errors, emoji: '🚨', icon: AlertTriangle, tone: 'red' },
  ];
}

/** Texto do estado vazio muda com a aba - "nenhuma mensagem" era vago demais. */
export function vazioPorArea(area, temBusca) {
  if (temBusca) {
    return { emoji: '🔍', titulo: 'Nada bateu com a busca', descricao: 'Tente outro nome, telefone ou trecho da mensagem.' };
  }
  if (area === 'chamados') {
    return { emoji: '🔧', titulo: 'Nenhum chamado de suporte ainda', descricao: 'Assim que alguém pedir suporte no grupo, aparece aqui na hora.' };
  }
  if (area === 'pausas') {
    return { emoji: '⏯️', titulo: 'Nenhuma pausa ou despausa ainda', descricao: 'Pausas de material enviadas nos grupos aparecem aqui automaticamente.' };
  }
  return { emoji: '📭', titulo: 'Tudo quieto por aqui', descricao: 'O painel está escutando os grupos em tempo real. As mensagens aparecem sozinhas.' };
}
