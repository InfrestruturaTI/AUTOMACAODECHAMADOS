import { cn } from '../lib/cn';
import { ROTULO_EXTERNO, ROTULO_STATUS } from '../lib/format'; /** Pontinho colorido do estado do atendimento. Substitui o emoji. */
export default function StatusDot({ status, externo = false, comTexto = false, className }) {
  const cfg = externo ? ROTULO_EXTERNO : (ROTULO_STATUS[status] ?? ROTULO_STATUS.PENDING);
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {' '}
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', cfg.cor)} />
      {comTexto && <span className="whitespace-nowrap">{cfg.texto}</span>}
    </span>
  );
}
