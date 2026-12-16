import { AlertTriangle, X } from 'lucide-react';

export default function ErrorBanner({ mensagem, onFechar }) {
  if (!mensagem) return null;

  return (
    <div className="mb-4 flex animate-slide-up items-start gap-3 rounded-2xl border border-red-300/60 bg-red-50/80 px-4 py-3 backdrop-blur-xl dark:border-red-500/25 dark:bg-red-500/10">
      <span className="mt-0.5 shrink-0 text-red-600 dark:text-red-400">
        <AlertTriangle size={17} />
      </span>
      <p className="min-w-0 flex-1 text-sm font-medium text-red-800 dark:text-red-300">{mensagem}</p>
      <button
        onClick={onFechar}
        aria-label="Fechar aviso"
        className="shrink-0 rounded-lg p-1 text-red-500 transition hover:bg-red-500/15"
      >
        <X size={15} />
      </button>
    </div>
  );
}
