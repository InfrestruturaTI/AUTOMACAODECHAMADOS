import { cn } from '../../lib/cn';

/**
 * Pontinho de "stream ligado". Fala do SSE painel <-> backend, nao do
 * WhatsApp - quem mostra o WhatsApp e a WahaPill, logo ao lado.
 */
export default function LiveIndicator({ connected }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
      <span className="relative flex h-2 w-2">
        {connected && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        )}
        <span
          className={cn(
            'relative inline-flex h-2 w-2 rounded-full',
            connected ? 'bg-emerald-500' : 'bg-amber-500'
          )}
        />
      </span>
      {connected ? 'Ao vivo' : 'Reconectando...'}
    </span>
  );
}
