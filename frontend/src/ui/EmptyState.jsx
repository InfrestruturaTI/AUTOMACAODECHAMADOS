import { cn } from '../lib/cn';

/** Estado vazio com emoji grande - mais acolhedor que so um icone cinza. */
export default function EmptyState({ emoji = '📭', titulo, descricao, acao, className }) {
  return (
    <div className={cn('flex animate-fade-in flex-col items-center justify-center gap-3 px-6 py-20 text-center', className)}>
      <div className="animate-float text-5xl" aria-hidden="true">
        {emoji}
      </div>
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{titulo}</p>
      {descricao && (
        <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">{descricao}</p>
      )}
      {acao}
    </div>
  );
}
