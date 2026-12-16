import { cn } from '../lib/cn';

/** Bloco cinza com brilho passando - usado enquanto a lista carrega. */
export default function Skeleton({ className }) {
  return (
    <div
      className={cn(
        'shimmer relative overflow-hidden rounded-lg bg-slate-200/70 dark:bg-white/[.07]',
        className
      )}
    />
  );
}

/** Linhas falsas no formato da tabela, pra nao "pular" quando os dados chegam. */
export function TableSkeleton({ linhas = 6 }) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-white/5">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4" style={{ opacity: 1 - i * 0.12 }}>
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
      ))}
    </div>
  );
}
