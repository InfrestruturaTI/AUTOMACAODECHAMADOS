import { AlertTriangle, Hash } from 'lucide-react';

/**
 * Coluna "Resultado": guarda numero de chamado, item pausado OU a mensagem de
 * erro - por isso nao pode se chamar "Chamado".
 */
export default function CallResult({ call }) {
  if (call.reference) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900/[.05] px-2 py-1 font-mono text-[11px] font-semibold text-slate-700 dark:bg-white/[.07] dark:text-slate-200">
        <Hash size={11} className="opacity-50" />
        {call.reference}
      </span>
    );
  }

  if (call.error) {
    return (
      <span
        title={call.error}
        className="inline-flex max-w-[220px] items-start gap-1.5 text-[11px] font-medium leading-snug text-red-600 dark:text-red-400"
      >
        <AlertTriangle size={12} className="mt-0.5 shrink-0" />
        <span className="line-clamp-2">{call.error}</span>
      </span>
    );
  }

  return <span className="text-slate-300 dark:text-slate-600">—</span>;
}
