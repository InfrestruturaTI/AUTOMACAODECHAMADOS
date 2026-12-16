const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
export function hora(iso) {
  return HORA.format(new Date(iso));
}

export function dataHora(iso) {
  return DATA_HORA.format(new Date(iso));
}

/** Na lista de conversas: hora se for hoje, data se for mais antigo. */
export function horaOuData(iso) {
  const d = new Date(iso);
  const hoje = new Date();
  const mesmoDia =
    d.getDate() === hoje.getDate() &&
    d.getMonth() === hoje.getMonth() &&
    d.getFullYear() === hoje.getFullYear();
  return mesmoDia ? HORA.format(d) : DATA_HORA.format(d);
}

/** 5511999999999 -> +55 (11) 99999-9999; o resto volta cru. */
export function telefone(numero) {
  const d = String(numero ?? '').replace(/\D/g, '');
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return br ? `+55 (${br[1]}) ${br[2]}-${br[3]}` : String(numero ?? '');
}
/**
 * Número digitado pelo atendente -> dígitos prontos para o WhatsApp, ou null
 * se ainda não dá para fazer nada com o que foi escrito.
 *
 * Aceita "(62) 99999-9999", "62999999999" e "5562999999999". Sem DDI assume
 * 55: é assim que se digita no dia a dia, e o WhatsApp não aceita sem ele.
 */
export function numeroParaWhatsapp(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if (d.length === 12 || d.length === 13) return d;
  return null;
}

export function iniciais(nome, fallback = '?') {
  const partes = String(nome ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return fallback;
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const CORES = ['bg-[#c4461f]', 'bg-[#b45309]', 'bg-[#9a3412]', 'bg-[#7c2d12]', 'bg-[#a16207]'];
export function corAvatar(chave) {
  let hash = 0;
  for (const ch of String(chave ?? '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES[hash % CORES.length];
}

/**
 * Rotulo curto do estado do ticket, pra caber no Side Panel.
 * `cor` e usada no pontinho de estado - sem emoji, que renderiza diferente
 * em cada sistema e desalinha a lista.
 */
export const ROTULO_STATUS = {
  PENDING: { texto: 'Na fila', cor: 'bg-warning' },
  IN_PROGRESS: { texto: 'Em atendimento', cor: 'bg-success' },
  CLOSED: { texto: 'Encerrado', cor: 'bg-muted' },
};

/**
 * Conversa que alguém respondeu POR FORA do Hub sem assumir.
 *
 * Não é um estado do banco: é o `answered_externally_at` lido por cima do
 * IN_PROGRESS. Vale um rótulo próprio porque "em atendimento" sem nome ao lado
 * parecia conversa esquecida - e esta foi mesmo respondida, só que sem dono.
 */
export const ROTULO_EXTERNO = { texto: 'Atendida por fora', cor: 'bg-accent' };
