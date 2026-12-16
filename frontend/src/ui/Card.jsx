import { cn } from '../lib/cn';

export default function Card({ children, className, ...rest }) {
  return (
    <div className={cn('surface overflow-hidden', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ titulo, emoji, descricao, acoes, className }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 px-5 py-4 dark:border-white/5',
        className
      )}
    >
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight">
          {emoji && <span aria-hidden="true">{emoji}</span>}
          {titulo}
        </h2>
        {descricao && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{descricao}</p>
        )}
      </div>
      {acoes && <div className="flex items-center gap-2">{acoes}</div>}
    </div>
  );
}
