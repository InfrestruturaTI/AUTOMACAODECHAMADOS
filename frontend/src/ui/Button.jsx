import { Loader2 } from 'lucide-react';
import { cn } from '../lib/cn';

const VARIANTES = {
  primary:
    'bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-glow hover:brightness-110 active:brightness-95',
  success:
    'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-glow-emerald hover:brightness-110 active:brightness-95',
  danger:
    'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-glow hover:brightness-110 active:brightness-95',
  // Padrao das acoes do header: vidro com borda, nao compete com o primary.
  glass:
    'border border-slate-200/80 bg-white/70 text-slate-700 shadow-sm hover:border-brand-300 hover:bg-white hover:text-brand-700 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-200 dark:hover:border-brand-400/40 dark:hover:bg-white/[.09] dark:hover:text-white',
  ghost:
    'text-slate-500 hover:bg-slate-900/[.06] hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white',
  soft: 'bg-brand-500/10 text-brand-700 hover:bg-brand-500/20 dark:text-brand-300',
};

const TAMANHOS = {
  xs: 'h-7 gap-1.5 rounded-lg px-2.5 text-[11px]',
  sm: 'h-8 gap-1.5 rounded-xl px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-11 gap-2 rounded-2xl px-5 text-sm',
  icon: 'h-9 w-9 justify-center rounded-xl',
};

const TAMANHO_ICONE = { xs: 13, sm: 14, md: 16, lg: 17, icon: 17 };

export default function Button({
  as: Tag = 'button',
  variant = 'glass',
  size = 'sm',
  icon: Icon,
  iconRight: IconRight,
  loading = false,
  children,
  className,
  disabled,
  ...rest
}) {
  const px = TAMANHO_ICONE[size] ?? 14;

  return (
    <Tag
      disabled={Tag === 'button' ? disabled || loading : undefined}
      className={cn(
        'inline-flex shrink-0 select-none items-center font-semibold transition-all duration-200',
        'disabled:pointer-events-none disabled:opacity-50',
        'active:scale-[.97]',
        VARIANTES[variant],
        TAMANHOS[size],
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={px} className="animate-spin" />
      ) : (
        Icon && <Icon size={px} className="shrink-0" />
      )}
      {children}
      {IconRight && !loading && <IconRight size={px} className="shrink-0 opacity-70" />}
    </Tag>
  );
}
