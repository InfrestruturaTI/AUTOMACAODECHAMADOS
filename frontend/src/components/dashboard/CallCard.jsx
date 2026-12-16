import StatusBadge from '../StatusBadge';
import TypeBadge from '../TypeBadge';
import Avatar from './Avatar';
import CallResult from './CallResult';
import { formatHora, formatTelefone, tempoRelativo } from '../../lib/format';

/**
 * Mesma mensagem da tabela, empilhada - no celular a tabela so rolava pro
 * lado e ninguem lia a coluna de status, que e a que importa.
 */
export default function CallCard({ call, novo }) {
  return (
    <article className={`px-4 py-3.5 transition-colors ${novo ? 'animate-highlight' : ''}`}>
      <div className="flex items-start gap-3">
        <Avatar nome={call.requesterName} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">
              {call.requesterName || 'Desconhecido'}
            </p>
            <span
              className="shrink-0 text-[10px] tabular-nums text-slate-400"
              title={formatHora(call.receivedAt)}
            >
              {tempoRelativo(call.receivedAt)}
            </span>
          </div>
          <p className="truncate font-mono text-[10px] text-slate-400">{formatTelefone(call.phone)}</p>

          <p className="mt-2 line-clamp-3 rounded-r-lg border-l-2 border-slate-200 bg-slate-500/[.04] py-1 pl-2.5 pr-2 text-[13px] leading-snug text-slate-600 dark:border-white/10 dark:bg-white/[.02] dark:text-slate-300">
            {call.rawText}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <TypeBadge type={call.type} />
            <StatusBadge status={call.status} />
          </div>

          {(call.reference || call.error) && (
            <div className="mt-2 text-xs">
              <CallResult call={call} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
