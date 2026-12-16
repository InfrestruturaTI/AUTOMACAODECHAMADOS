import { cn } from '../../lib/cn';

const TONS = {
  slate: {
    bar: 'from-slate-400 to-slate-500',
    icone: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(100_116_139_/_0.7)]',
  },
  brand: {
    bar: 'from-brand-500 to-violet-600',
    icone: 'bg-brand-500/12 text-brand-600 dark:text-brand-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(99_102_241_/_0.8)]',
  },
  blue: {
    bar: 'from-sky-500 to-blue-600',
    icone: 'bg-blue-500/12 text-blue-600 dark:text-blue-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(59_130_246_/_0.8)]',
  },
  emerald: {
    bar: 'from-emerald-500 to-teal-600',
    icone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(16_185_129_/_0.8)]',
  },
  teal: {
    bar: 'from-teal-500 to-cyan-600',
    icone: 'bg-teal-500/12 text-teal-600 dark:text-teal-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(20_184_166_/_0.8)]',
  },
  orange: {
    bar: 'from-amber-500 to-orange-600',
    icone: 'bg-orange-500/12 text-orange-600 dark:text-orange-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(249_115_22_/_0.8)]',
  },
  amber: {
    bar: 'from-yellow-400 to-amber-500',
    icone: 'bg-amber-500/12 text-amber-600 dark:text-amber-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(245_158_11_/_0.8)]',
  },
  red: {
    bar: 'from-rose-500 to-red-600',
    icone: 'bg-red-500/12 text-red-600 dark:text-red-300',
    brilho: 'group-hover:shadow-[0_18px_40px_-20px_rgb(239_68_68_/_0.8)]',
  },
};

/**
 * Card de numero do topo. `share` (0-1) desenha a barra de proporcao em
 * relacao ao total da aba - sem isso "3 chamados" nao diz se e muito ou pouco.
 */
export default function StatCard({ label, value, emoji, icon: Icon, tone = 'slate', share = 0, destaque }) {
  const t = TONS[tone] ?? TONS.slate;

  return (
    <div
      className={cn(
        'surface group relative p-4 transition-all duration-300',
        'hover:-translate-y-1',
        t.brilho,
        destaque && 'ring-1 ring-inset ring-red-500/30'
      )}
    >
      {/* Fita superior colorida: identifica o card de relance. */}
      <div className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', t.bar)} />

      <div className="flex items-start justify-between gap-2">
        <div
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6',
            t.icone
          )}
        >
          <Icon size={21} />
        </div>
        <span className="text-lg opacity-70 transition-opacity group-hover:opacity-100" aria-hidden="true">
          {emoji}
        </span>
      </div>

      <p className="mt-3 text-3xl font-black leading-none tracking-tighter tabular-nums">{value}</p>
      <p className="mt-1.5 truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
        <div
          className={cn('h-full rounded-full bg-gradient-to-r transition-[width] duration-700 ease-out', t.bar)}
          style={{ width: `${Math.min(100, Math.round(share * 100))}%` }}
        />
      </div>
    </div>
  );
}
