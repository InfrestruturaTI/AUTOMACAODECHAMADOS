const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const SO_HORA = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export function formatTime(iso) {
  return DATA_HORA.format(new Date(iso));
}

export function formatHora(iso) {
  return SO_HORA.format(new Date(iso));
}

export function formatDataCurta(iso) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * "agora", "há 3 min", "há 2 h"... O painel fica aberto o dia inteiro e o
 * horario cru nao responde a pergunta que a operacao faz, que e "isso chegou
 * agora ou faz tempo?".
 */
export function tempoRelativo(iso) {
  const segundos = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (segundos < 45) return 'agora';
  if (segundos < 3600) return `há ${Math.round(segundos / 60)} min`;
  if (segundos < 86400) return `há ${Math.round(segundos / 3600)} h`;
  return `há ${Math.round(segundos / 86400)} d`;
}

/**
 * Formata so o que e telefone brasileiro de verdade (55 + DDD + 8/9 digitos).
 * O mesmo campo tambem carrega id de grupo do WhatsApp (18 digitos) - esse
 * volta cru, porque mascarar de telefone faria o painel mentir.
 */
export function formatTelefone(phone) {
  if (!phone) return '';
  const digitos = String(phone).replace(/\D/g, '');
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digitos);
  if (!br) return String(phone);
  return `+55 (${br[1]}) ${br[2]}-${br[3]}`;
}

/** Iniciais pro avatar do remetente. */
export function iniciais(nome) {
  if (!nome) return '??';
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '??';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const CORES_AVATAR = [
  'from-indigo-500 to-violet-600',
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-fuchsia-500 to-purple-600',
];

/** Cor estavel por pessoa: mesmo nome sempre cai no mesmo gradiente. */
export function corAvatar(nome) {
  let hash = 0;
  for (const ch of String(nome ?? '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES_AVATAR[hash % CORES_AVATAR.length];
}
