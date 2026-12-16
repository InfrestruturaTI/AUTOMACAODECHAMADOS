import { cn } from '../lib/cn';

const TONS = {
  slate: 'bg-slate-500/10 text-slate-600 ring-slate-500/20 dark:text-slate-300',
  brand: 'bg-brand-500/12 text-brand-700 ring-brand-500/25 dark:text-brand-300',
  blue: 'bg-blue-500/12 text-blue-700 ring-blue-500/25 dark:text-blue-300',
  emerald: 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300',
  teal: 'bg-teal-500/12 text-teal-700 ring-teal-500/25 dark:text-teal-300',
  orange: 'bg-orange-500/12 text-orange-700 ring-orange-500/25 dark:text-orange-300',
  amber: 'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300',
  red: 'bg-red-500/12 text-red-700 ring-red-500/25 dark:text-red-300',
};

/** Pilula de rotulo - base dos badges de status, tipo e sessao do WhatsApp. */
export default function Badge({ tone = 'slate', icon: Icon, emoji, children, className, ...rest }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1',
        'text-[11px] font-semibold leading-none ring-1 ring-inset',
        TONS[tone] ?? TONS.slate,
        className
      )}
      {...rest}
    >
      {emoji && <span aria-hidden="true">{emoji}</span>}
      {Icon && <Icon size={13} className="shrink-0" />}
      {children}
    </span>
  );
}
