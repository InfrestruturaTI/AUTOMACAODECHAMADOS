import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';
const COR_ESTADO = {
  ONLINE: 'bg-success',
  BUSY: 'bg-warning',
  OFFLINE: 'bg-muted',
}; /** Escolhe para quem passar a conversa. Mostra quem está online primeiro. */
export default function TransferMenu({ ticket, onTransferir, onFechar }) {
  const [users, setUsers] = useState(null);
  const [erro, setErro] = useState(null);

  // Esc fecha, como em qualquer caixa modal. Sem isto a tecla atravessava
  // para a conversa por baixo e fechava a conversa toda, não o menu.
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onFechar]);

  useEffect(() => {
    api
      .usuários()
      .then(({ users: lista }) =>
        // Online no topo: é para esses que faz sentido transferir agora.
        setUsers([...lista].sort((a, b) => (a.status === 'ONLINE' ? -1 : 1))),
      )
      .catch((err) => setErro(err.message));
  }, []);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
      onClick={onFechar}
      data-camada="transferir"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs animate-pop-in rounded-lg border border-border bg-surface p-3 shadow-pop"
      >
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-bold">Transferir conversa</p>
          <button onClick={onFechar} aria-label="Fechar">
            <X size={14} className="text-muted hover:text-text" />
          </button>
        </div>

        {erro && <p className="px-1 py-3 text-[11px] text-danger">{erro}</p>}

        {!users && !erro && (
          <div className="flex justify-center py-6">
            <Loader2 size={18} className="animate-spin text-accent" />
          </div>
        )}

        <div className="max-h-72 space-y-0.5 overflow-y-auto">
          {users?.map((u) => {
            const atual = u.id === ticket.assigned_user_id;
            return (
              <button
                key={u.id}
                disabled={atual}
                onClick={() => {
                  onTransferir(ticket.id, { userId: u.id, forcar: true });
                  onFechar();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition',
                  atual ? 'cursor-default bg-accent/10' : 'hover:bg-surface-2 ',
                )}
              >
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    COR_ESTADO[u.status] ?? COR_ESTADO.OFFLINE,
                  )}
                />{' '}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold">{u.name}</span>
                  <span className="block truncate text-[10px] text-muted">
                    {u.role === 'ADMIN' ? 'Administrador' : 'Atendente'}{' '}
                    {atual ? ' · já está com esta conversa' : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
