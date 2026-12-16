import { Search, X } from 'lucide-react';
import { cn } from '../lib/cn';

/** Busca da lista - filtra no cliente, nada vai pro backend. */
export default function SearchInput({ value, onChange, placeholder = 'Buscar...', className }) {
  return (
    <div className={cn('relative', className)}>
      <Search
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          'h-9 w-full rounded-xl border border-slate-200/80 bg-white/70 pl-9 pr-8 text-xs font-medium',
          'outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-white',
          'dark:border-white/10 dark:bg-white/[.04] dark:focus:bg-white/[.08]',
          '[&::-webkit-search-cancel-button]:appearance-none'
        )}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Limpar busca"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-900/[.06] hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
