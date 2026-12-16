import { RefreshCw } from 'lucide-react';
import Card from '../../ui/Card';
import EmptyState from '../../ui/EmptyState';
import Button from '../../ui/Button';
import { TableSkeleton } from '../../ui/Skeleton';
import CallCard from './CallCard';
import CallRow from './CallRow';

const COLUNAS = ['Horário', 'Remetente', 'Mensagem', 'Tipo', 'Status', 'Resultado'];

export default function CallsTable({ calls, loading, vazio, novosIds, onRecarregar }) {
  if (loading) {
    return (
      <Card>
        <TableSkeleton />
      </Card>
    );
  }

  if (calls.length === 0) {
    return (
      <Card>
        <EmptyState
          emoji={vazio.emoji}
          titulo={vazio.titulo}
          descricao={vazio.descricao}
          acao={
            <Button icon={RefreshCw} onClick={onRecarregar} className="mt-1">
              Atualizar
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <Card>
      <div className="max-h-[66vh] overflow-auto">
        {/* Tabela no desktop, cards empilhados no celular. */}
        <table className="hidden w-full text-left text-sm lg:table">
          <thead className="sticky top-0 z-[1] bg-slate-50/90 backdrop-blur-xl dark:bg-night-900/90">
            <tr className="border-b border-slate-200/80 dark:border-white/10">
              {COLUNAS.map((coluna) => (
                <th
                  key={coluna}
                  className="px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  {coluna}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {calls.map((call) => (
              <CallRow key={call.id} call={call} novo={novosIds.has(call.id)} />
            ))}
          </tbody>
        </table>

        <div className="divide-y divide-slate-100 dark:divide-white/5 lg:hidden">
          {calls.map((call) => (
            <CallCard key={call.id} call={call} novo={novosIds.has(call.id)} />
          ))}
        </div>
      </div>
    </Card>
  );
}
