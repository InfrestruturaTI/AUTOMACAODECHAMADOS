import { cn } from '../../lib/cn';
import { AREAS } from '../../lib/calls';

/** Separacao principal: chamado de suporte x pausa/despausa. */
export default function AreaTabs({ value, counts, onChange }) {
  return (
    <nav className="flex gap-1 overflow-x-auto pb-px" aria-label="Áreas do painel">
      {AREAS.map((a) => {
        const ativo = value === a.key;
        return (
          <button
            key={a.key}
            onClick={() => onChange(a.key)}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'group relative flex shrink-0 items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors',
              ativo
                ? 'text-brand-600 dark:text-brand-300'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
            )}
          >
            <span aria-hidden="true">{a.emoji}</span>
            {a.label}
            <span
              className={cn(
                'rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums transition-colors',
                ativo
                  ? 'bg-brand-500/15 text-brand-700 dark:text-brand-300'
                  : 'bg-slate-900/[.06] text-slate-500 dark:bg-white/10 dark:text-slate-400'
              )}
            >
              {counts[a.key]}
            </span>
            {/* Sublinhado em gradiente: cresce de 0 na aba inativa. */}
            <span
              className={cn(
                'absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-brand-500 to-violet-500 transition-transform duration-300',
                ativo ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-50'
              )}
            />
          </button>
        );
      })}
    </nav>
  );
}
