import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  MoreVertical,
  Pencil,
  RotateCcw,
  UserPlus,
  Users,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { telefone } from '../lib/format';
import Avatar from './Avatar';
import StatusDot from './StatusDot';
import TransferMenu from './TransferMenu'; /**
 * Cabecalho da conversa. As acoes raras vivem num menu de tres pontos - no
 * Side Panel nao ha largura para seis botoes lado a lado.
 */
export default function ChatHeader({
  ticket,
  meu,
  onVoltar,
  onAssumir,
  onTransferir,
  onEditar,
  onArquivar,
  onSilenciar,
  onFechar,
  onReabrir,
}) {
  const [menu, setMenu] = useState(false);
  const [transferir, setTransferir] = useState(false);
  // Pedido de confirmação para tirar a conversa a quem já a tem.
  const [confirmar, setConfirmar] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!menu) return undefined;
    const fora = (e) => !ref.current?.contains(e.target) && setMenu(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menu]);

  // Esc fecha a confirmação em vez de sair da conversa - ver o `data-camada`
  // na caixa, que é como a conversa sabe que há algo por cima dela.
  useEffect(() => {
    if (!confirmar) return undefined;
    const tecla = (e) => e.key === 'Escape' && setConfirmar(false);
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [confirmar]);

  const nome =
    ticket.contact_name || (ticket.is_group ? 'Grupo sem nome' : telefone(ticket.phone_number));
  const fechado = ticket.status === 'CLOSED';
  const arquivado = Boolean(ticket.archived_at);
  // Atendida por fora, sem dono: houve resposta, mas não há responsável.
  const porFora = Boolean(ticket.answered_externally_at) && !ticket.assigned_user_id;

  /**
   * Assumir conversa que já tem atendente não é recusado - é perguntado.
   *
   * O servidor continua a exigir `forcar` para trocar o dono (sem isso, dois
   * atendentes respondiam o mesmo cliente sem nunca saber um do outro), mas
   * quem clica aqui está a dizer que quer mesmo. Antes o painel só mostrava o
   * erro, e não havia como seguir em frente.
   */
  function pedirParaAssumir() {
    if (ticket.assigned_user_id) return setConfirmar(true);
    onAssumir(ticket.id);
  }

  const itens = [
    { chave: 'editar', Icone: Pencil, texto: 'Editar nome e tags', acao: onEditar },
    {
      chave: 'transferir',
      Icone: Users,
      texto: 'Transferir para...',
      acao: () => setTransferir(true),
      esconder: fechado,
    },
    {
      chave: 'arquivar',
      Icone: arquivado ? ArchiveRestore : Archive,
      texto: arquivado ? 'Desarquivar' : 'Arquivar',
      acao: () => onArquivar(!arquivado),
    },
    {
      chave: 'silenciar',
      Icone: ticket.muted ? Bell : BellOff,
      texto: ticket.muted ? 'Reativar avisos' : 'Silenciar',
      acao: () => onSilenciar(!ticket.muted),
    },
    {
      chave: 'reabrir',
      Icone: RotateCcw,
      texto: 'Reabrir atendimento',
      acao: onReabrir,
      esconder: !fechado,
    },
  ].filter((i) => !i.esconder);

  return (
    <header className="relative flex items-center gap-1.5 border-b border-border bg-chat-bar px-2 py-2 lg:gap-2 lg:px-4 lg:py-3">
      {/* No modo de aba a lista fica sempre à vista, então não há "voltar". */}
      <button
        onClick={onVoltar}
        aria-label="Voltar à lista"
        className="toque rounded-lg p-1.5 text-muted transition hover:bg-surface-2 lg:hidden"
      >
        <ArrowLeft size={17} />
      </button>

      <Avatar
        nome={ticket.contact_name}
        chave={ticket.phone_number}
        foto={ticket.contact_avatar}
        size={34}
        grupo={ticket.is_group}
      />

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-[13px] font-bold leading-tight lg:text-[15px]">
          {nome}
          {ticket.muted && <BellOff size={12} className="shrink-0 text-muted" />}
          {arquivado && <Archive size={12} className="shrink-0 text-muted" />}
        </p>
        <p className="flex items-center gap-1.5 truncate text-[10px] text-muted lg:text-[11px]">
          {ticket.is_group && <Users size={10} className="shrink-0" />}
          <StatusDot status={ticket.status} externo={porFora} comTexto />
          {ticket.assigned_user_name
            ? `· ${ticket.assigned_user_name}`
            : porFora
              ? '· respondida fora do sistema'
              : '· sem atendente'}{' '}
        </p>
      </div>

      {!fechado && !meu && (
        <button
          onClick={pedirParaAssumir}
          title={
            ticket.assigned_user_id
              ? `Esta conversa está com ${ticket.assigned_user_name ?? 'outro atendente'}`
              : 'Assumir esta conversa'
          }
          className="flex shrink-0 items-center gap-1 rounded-lg bg-accent/10 px-2 py-1.5 text-[11px] font-bold text-accent transition hover:bg-accent/20"
        >
          <UserPlus size={13} />
          <span className="hidden lg:inline">Assumir</span>
        </button>
      )}

      {!fechado && (
        <button
          onClick={() => onFechar(ticket.id)}
          title="Encerrar atendimento"
          className="shrink-0 toque rounded-lg p-1.5 text-muted transition hover:bg-success/10 hover:text-success"
        >
          <CheckCircle2 size={17} />
        </button>
      )}

      <div ref={ref} className="relative shrink-0">
        <button
          onClick={() => setMenu((v) => !v)}
          title="Mais ações"
          aria-expanded={menu}
          className="toque rounded-lg p-1.5 text-muted transition hover:bg-surface-2"
        >
          <MoreVertical size={17} />
        </button>

        {menu && (
          <div className="absolute right-0 top-[calc(100%+6px)] z-20 w-56 animate-fade-in rounded-xl border border-border bg-surface p-1 shadow-pop">
            {itens.map(({ chave, Icone, texto, acao }) => (
              <button
                key={chave}
                onClick={() => {
                  setMenu(false);
                  acao();
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition',
                  'hover:bg-accent/10',
                )}
              >
                <Icone size={14} className="shrink-0 text-muted" />
                {texto}
              </button>
            ))}
          </div>
        )}
      </div>

      {confirmar && (
        <div
          data-camada="assumir"
          className="absolute right-2 top-[calc(100%-2px)] z-30 w-[min(280px,calc(100vw-24px))] animate-pop-in rounded-xl border border-border bg-surface p-3 shadow-pop"
        >
          <p className="text-xs font-bold">
            Esta conversa está com {ticket.assigned_user_name ?? 'outro atendente'}.
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Assumir passa o atendimento para você — quem estava com ela deixa de ser o responsável.
          </p>
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button
              onClick={() => setConfirmar(false)}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-muted transition hover:bg-surface-2"
            >
              Cancelar
            </button>
            <button
              onClick={() => {
                setConfirmar(false);
                onAssumir(ticket.id, { forcar: true });
              }}
              className="rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-bold text-on-accent transition hover:brightness-110"
            >
              Assumir mesmo assim
            </button>
          </div>
        </div>
      )}

      {transferir && (
        <TransferMenu
          ticket={ticket}
          onTransferir={onTransferir}
          onFechar={() => setTransferir(false)}
        />
      )}
    </header>
  );
}
