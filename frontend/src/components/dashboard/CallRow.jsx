import StatusBadge from '../StatusBadge';
import TypeBadge from '../TypeBadge';
import Avatar from './Avatar';
import CallResult from './CallResult';
import { formatDataCurta, formatHora, formatTelefone, tempoRelativo } from '../../lib/format';

/** Linha da tabela (>= lg). Abaixo disso o CallCard assume. */
export default function CallRow({ call, novo }) {
  return (
    <tr
      className={`group align-top transition-colors hover:bg-brand-500/[.04] dark:hover:bg-white/[.03] ${
        novo ? 'animate-highlight' : ''
      }`}
    >
      <td className="whitespace-nowrap px-5 py-3.5">
        <p className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
          {formatHora(call.receivedAt)}
        </p>
        <p className="mt-0.5 text-[10px] text-slate-400" title={formatDataCurta(call.receivedAt)}>
          {tempoRelativo(call.receivedAt)}
        </p>
      </td>

      <td className="px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <Avatar nome={call.requesterName} />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">
              {call.requesterName || 'Desconhecido'}
            </p>
            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
              {formatTelefone(call.phone)}
            </p>
          </div>
        </div>
      </td>

      <td className="max-w-sm px-5 py-3.5">
        <p className="line-clamp-2 rounded-r-lg border-l-2 border-slate-200 bg-slate-500/[.04] py-1 pl-2.5 pr-2 text-[13px] leading-snug text-slate-600 dark:border-white/10 dark:bg-white/[.02] dark:text-slate-300">
          {call.rawText}
        </p>
      </td>

      <td className="px-5 py-3.5">
        <TypeBadge type={call.type} />
      </td>

      <td className="px-5 py-3.5">
        <StatusBadge status={call.status} />
      </td>

      <td className="px-5 py-3.5">
        <CallResult call={call} />
      </td>
    </tr>
  );
}
