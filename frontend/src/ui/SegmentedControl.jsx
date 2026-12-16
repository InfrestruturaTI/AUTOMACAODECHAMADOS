import { cn } from '../lib/cn';

/**
 * Grupo de filtros mutuamente exclusivos (Todos / Concluidas / Erros...).
 * `options` = [{ key, label, emoji?, count? }].
 */
export default function SegmentedControl({ options, value, onChange, className }) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200/70 bg-white/60 p-1',
        'backdrop-blur-xl dark:border-white/10 dark:bg-white/[.04]',
        className
      )}
    >
      {options.map((opt) => {
        const ativo = value === opt.key;
        return (
          <button
            key={opt.key}
            role="tab"
            aria-selected={ativo}
            onClick={() => onChange(opt.key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-200',
              ativo
                ? 'bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-glow'
                : 'text-slate-500 hover:bg-slate-900/[.05] hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white'
            )}
          >
            {opt.emoji && <span aria-hidden="true">{opt.emoji}</span>}
            {opt.label}
            {opt.count != null && (
              <span
                className={cn(
                  'rounded-md px-1.5 py-0.5 text-[10px] tabular-nums',
                  ativo ? 'bg-white/25' : 'bg-slate-900/[.07] dark:bg-white/10'
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
