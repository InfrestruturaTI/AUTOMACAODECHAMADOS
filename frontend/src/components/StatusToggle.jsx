import { Loader2 } from 'lucide-react';
import { cn } from '../lib/cn';

/**
 * Liga/desliga uma area da automacao. Desenhado como switch de verdade (pino
 * que corre de um lado pro outro) porque o estado precisa ser legivel de
 * longe - o painel fica numa TV na operacao.
 */
export default function StatusToggle({ label, enabled, loading, onToggle, icon: Icon }) {
  return (
    <button
      onClick={onToggle}
      disabled={loading}
      role="switch"
      aria-checked={enabled}
      title={enabled ? `${label} - clique para desativar` : `${label} - clique para ativar`}
      className={cn(
        'group inline-flex h-9 items-center gap-2.5 rounded-full py-1 pl-1 pr-3.5 text-xs font-bold transition-all duration-300',
        'disabled:cursor-not-allowed disabled:opacity-60 active:scale-[.97]',
        enabled
          ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-glow-emerald'
          : 'border border-slate-200/80 bg-white/70 text-slate-500 hover:text-slate-700 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-400 dark:hover:text-slate-200'
      )}
    >
      <span
        className={cn(
          'relative flex h-7 w-7 items-center justify-center rounded-full transition-colors',
          enabled ? 'bg-white/25' : 'bg-slate-200 dark:bg-white/10'
        )}
      >
        {loading ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
        {/* Ponto piscando reforca "isto esta rodando agora". */}
        {enabled && !loading && (
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-white shadow ring-2 ring-emerald-500" />
        )}
      </span>
      {label}
    </button>
  );
}
