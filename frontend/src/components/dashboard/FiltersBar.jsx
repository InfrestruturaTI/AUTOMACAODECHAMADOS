import { RefreshCw } from 'lucide-react';
import Button from '../../ui/Button';
import SearchInput from '../../ui/SearchInput';
import SegmentedControl from '../../ui/SegmentedControl';
import { STATUS_FILTERS } from '../../lib/calls';

export default function FiltersBar({ statusFilter, onStatusChange, contagens, busca, onBuscaChange, loading, onRecarregar }) {
  const opcoes = STATUS_FILTERS.map((f) => ({ ...f, count: contagens[f.key] }));

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <SegmentedControl options={opcoes} value={statusFilter} onChange={onStatusChange} />
      <SearchInput
        value={busca}
        onChange={onBuscaChange}
        placeholder="Buscar remetente, telefone, chamado..."
        className="min-w-[200px] flex-1 sm:max-w-xs"
      />
      <Button icon={RefreshCw} onClick={onRecarregar} loading={loading} size="md" className="ml-auto">
        Atualizar
      </Button>
    </div>
  );
}
