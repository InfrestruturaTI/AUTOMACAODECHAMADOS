import { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn';

/**
 * Dropdown simples (sem dependencia nova). Fecha no clique fora e no Esc.
 * Existe pra tirar os 6 botoes de acao manual da barra do header - eles
 * quebravam em duas linhas e empurravam o titulo.
 */
export default function Menu({ trigger, children, align = 'right', className }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!aberto) return undefined;

    const onClique = (e) => {
      if (!ref.current?.contains(e.target)) setAberto(false);
    };
    const onTecla = (e) => {
      if (e.key === 'Escape') setAberto(false);
    };

    document.addEventListener('mousedown', onClique);
    document.addEventListener('keydown', onTecla);
    return () => {
      document.removeEventListener('mousedown', onClique);
      document.removeEventListener('keydown', onTecla);
    };
  }, [aberto]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      {trigger({ aberto, alternar: () => setAberto((v) => !v) })}
      {aberto && (
        <div
          className={cn(
            'absolute top-[calc(100%+8px)] z-50 w-64 origin-top animate-scale-in rounded-2xl p-1.5',
            'border border-slate-200/80 bg-white/90 shadow-card-hover backdrop-blur-2xl',
            'dark:border-white/10 dark:bg-night-900/90',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {typeof children === 'function' ? children({ fechar: () => setAberto(false) }) : children}
        </div>
      )}
    </div>
  );
}

export function MenuLabel({ children }) {
  return (
    <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
      {children}
    </p>
  );
}

export function MenuItem({ emoji, icon: Icon, label, descricao, loading, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition',
        'hover:bg-brand-500/10 disabled:opacity-50',
        'dark:hover:bg-white/[.07]'
      )}
    >
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm',
          'bg-slate-100 dark:bg-white/[.07]',
          loading && 'animate-pulse'
        )}
        aria-hidden="true"
      >
        {Icon ? <Icon size={15} className="text-slate-600 dark:text-slate-300" /> : emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
          {label}
        </span>
        {descricao && (
          <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
            {descricao}
          </span>
        )}
      </span>
    </button>
  );
}
