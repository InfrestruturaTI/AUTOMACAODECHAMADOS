import { QrCode, WifiOff, Loader2, CheckCircle2 } from 'lucide-react';
import Badge from '../ui/Badge';

/**
 * Faixa de alerta no topo do painel quando a sessao do WhatsApp nao esta
 * conectada. Existe porque a queda da sessao era INVISIVEL: o WAHA para de
 * mandar mensagem e o painel continuava mostrando tudo "ativado", como se os
 * grupos so estivessem quietos.
 *
 * Nao renderiza nada quando esta tudo certo - alerta que fica sempre na tela
 * vira paisagem e ninguem le.
 */
export default function WahaAlert({ waha }) {
  if (!waha || waha.healthy) return null;

  const reconectando = waha.status === 'STARTING';

  const cfg = waha.needsQr
    ? {
        Icon: QrCode,
        emoji: '📷',
        titulo: 'WhatsApp desconectado — precisa ler o QR code',
        corpo:
          'A sessao foi deslogada, entao NENHUMA mensagem esta chegando. Abra o painel do WAHA em ' +
          'http://127.0.0.1:3000 (na maquina do servidor) e escaneie o QR em WhatsApp > Dispositivos conectados.',
        classe:
          'border-amber-300/70 bg-amber-50/80 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
        barra: 'from-amber-400 to-orange-500',
      }
    : reconectando
      ? {
          Icon: Loader2,
          emoji: '🔄',
          titulo: 'Reconectando ao WhatsApp...',
          corpo: 'A sessao esta subindo. Se ficar preso aqui, provavelmente vai pedir o QR code.',
          classe:
            'border-blue-300/70 bg-blue-50/80 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200',
          barra: 'from-sky-400 to-blue-500',
        }
      : {
          Icon: WifiOff,
          emoji: '🚨',
          titulo: 'WhatsApp fora do ar — nenhuma mensagem esta sendo recebida',
          corpo:
            `Status da sessao: ${waha.status}. ` +
            'O sistema esta tentando reconectar sozinho. Se nao voltar, reinicie a sessao no painel do WAHA.',
          classe:
            'border-red-300/70 bg-red-50/80 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
          barra: 'from-rose-500 to-red-600',
        };

  const { Icon } = cfg;

  return (
    <div
      className={`relative mb-5 flex animate-slide-up items-start gap-3 overflow-hidden rounded-2xl border px-4 py-3.5 backdrop-blur-xl ${cfg.classe}`}
    >
      <div className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${cfg.barra}`} />
      <Icon size={20} className={`ml-1 mt-0.5 shrink-0 ${reconectando ? 'animate-spin' : ''}`} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <span aria-hidden="true">{cfg.emoji}</span>
          {cfg.titulo}
        </p>
        <p className="mt-1 text-xs leading-relaxed opacity-90">{cfg.corpo}</p>
        {waha.lastWorkingAt && (
          <p className="mt-1.5 text-[11px] opacity-70">
            Última vez conectado: {new Date(waha.lastWorkingAt).toLocaleString('pt-BR')}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Indicador discreto (usado no header) do estado da sessao do WhatsApp -
 * complementa o "ao vivo" que so diz se o PAINEL esta conectado no backend,
 * nao se o WhatsApp esta conectado.
 */
export function WahaPill({ waha }) {
  if (!waha) return null;

  const ok = waha.healthy;
  const Icon = ok ? CheckCircle2 : waha.needsQr ? QrCode : WifiOff;

  return (
    <Badge
      tone={ok ? 'emerald' : 'red'}
      icon={Icon}
      title={`Sessão "${waha.session}": ${waha.detail}`}
      className={ok ? '' : 'animate-pulse'}
    >
      {ok ? 'WhatsApp conectado' : 'WhatsApp desconectado'}
    </Badge>
  );
}
