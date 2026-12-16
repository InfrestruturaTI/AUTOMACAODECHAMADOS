import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  CheckSquare,
  BellOff,
  CheckCircle2,
  Loader2,
  MailOpen,
  MessageCircle,
  MessageCirclePlus,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { numeroParaWhatsapp, telefone } from '../lib/format';
import Avatar from './Avatar';
import ContextMenu from './ContextMenu';
import InboxSkeleton from './InboxSkeleton';
import TicketItem from './TicketItem';

// Nomes e ordem vindos do design. "Resolvidos" é o que lá se chama ao que
// aqui é um atendimento encerrado.
const ABAS = [
  { key: 'todos', label: 'Todas' },
  { key: 'naoLidas', label: 'Não lidas', contador: 'conversas_nao_lidas' },
  { key: 'fila', label: 'Fila', contador: 'pendentes' },
  { key: 'meus', label: 'Meus', contador: 'meus' },
  { key: 'resolvidos', label: 'Resolvidos' },
  { key: 'arquivadas', label: 'Arquivadas', contador: 'arquivadas' },
];

const VAZIO = {
  naoLidas: 'Tudo lido.',
  fila: 'A fila está limpa.',
  meus: 'Você ainda não assumiu nenhuma conversa.',
  resolvidos: 'Nenhum atendimento encerrado ainda.',
  arquivadas: 'Nada arquivado. Arquivar tira da lista sem encerrar o atendimento.',
  todos: 'Assim que alguém mandar mensagem, ela aparece aqui.',
};

/** Cabeçalho de secção dos resultados - separa conversa de contacto. */
function Secao({ texto }) {
  return (
    <p className="px-3 pb-1 pt-3 text-2xs font-bold uppercase tracking-[.14em] text-muted lg:px-4">
      {texto}
    </p>
  );
}

/**
 * Contacto guardado que ainda não tem conversa na lista, ou um número cru
 * acabado de digitar. Clicar abre o atendimento - é por aqui que se fala
 * primeiro com alguém.
 */
function LinhaContacto({ nome, numero, foto, aguardar, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={aguardar}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2 disabled:opacity-60 lg:px-4"
    >
      <Avatar nome={nome} chave={numero} foto={foto} size={34} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{nome || telefone(numero)}</p>
        <p className="truncate text-xs text-muted">
          {nome ? telefone(numero) : 'Começar um atendimento'}
        </p>
      </div>
      {aguardar ? (
        <Loader2 size={15} className="shrink-0 animate-spin text-accent" />
      ) : (
        <MessageCirclePlus size={15} className="shrink-0 text-muted" />
      )}
    </button>
  );
}

export default function InboxList({
  tickets,
  filtro,
  onFiltro,
  contadores,
  selecionadoId,
  carregando,
  ligado,
  busca,
  onBusca,
  resultados,
  buscando,
  onIniciarConversa,
  onAbrir,
  onRecarregar,
  onArquivar,
  onSilenciar,
  onFecharTicket,
  onReabrir,
  onTransferir,
  onFixar,
  onMarcarNaoLido,
}) {
  const [menu, setMenu] = useState(null);
  /**
   * Selecao em lote.
   *
   * Nao ha um botao "modo selecao": ter alguma conversa marcada JA e o modo,
   * como no WhatsApp. Entra-se segurando o dedo numa linha (ou pelo menu do
   * botao direito) e sai-se desmarcando a ultima.
   */
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [arquivandoLote, setArquivandoLote] = useState(false);
  const modoSelecao = selecionados.size > 0;

  const alternarSelecao = useCallback((id) => {
    setSelecionados((anterior) => {
      const proximo = new Set(anterior);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  }, []);

  const limparSelecao = useCallback(() => setSelecionados(new Set()), []);

  // Na aba "Arquivadas" o lote so pode ser para desarquivar - arquivar o que
  // ja esta arquivado nao faz nada e deixaria a pessoa a achar que falhou.
  const desarquivando = filtro === 'arquivadas';

  async function arquivarSelecionados() {
    setArquivandoLote(true);
    try {
      // Em paralelo: 30 conversas em fila davam uma espera de varios segundos
      // com a lista a mexer-se a cada resposta. `allSettled` porque uma que
      // falhe nao pode impedir as outras de serem arquivadas.
      await Promise.allSettled(
        [...selecionados].map((id) => onArquivar(id, !desarquivando)),
      );
      limparSelecao();
    } finally {
      setArquivandoLote(false);
    }
  }
  // Resolver o número no WhatsApp demora alguns segundos - sem este sinal a
  // pessoa clica outra vez achando que não pegou.
  const [abrindo, setAbrindo] = useState(null);
  const campoBusca = useRef(null);

  // ⌘K / Ctrl+K salta para a busca, como o design anuncia na própria caixa.
  useEffect(() => {
    const atalho = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        campoBusca.current?.focus();
      }
    };
    document.addEventListener('keydown', atalho);
    return () => document.removeEventListener('keydown', atalho);
  }, []);

  /** Mesmas ações do menu ⋮ da conversa, agora no botão direito da lista. */
  function abrirMenu(evento, ticket) {
    const arquivado = Boolean(ticket.archived_at);
    const fechado = ticket.status === 'CLOSED';

    setMenu({
      x: evento.clientX,
      y: evento.clientY,
      itens: [
        {
          chave: 'abrir',
          Icone: MessageCircle,
          texto: 'Abrir conversa',
          acao: () => onAbrir(ticket.id),
        },
        {
          chave: 'transferir',
          Icone: Users,
          texto: 'Transferir para...',
          acao: () => onTransferir(ticket),
          esconder: fechado,
        },
        {
          chave: 'fixar',
          Icone: ticket.pinned_at ? PinOff : Pin,
          texto: ticket.pinned_at ? 'Desafixar' : 'Fixar no topo',
          acao: () => onFixar(ticket.id, !ticket.pinned_at),
        },
        {
          chave: 'naoLida',
          Icone: MailOpen,
          texto: 'Marcar como não lida',
          acao: () => onMarcarNaoLido(ticket.id),
          esconder: ticket.unread_count > 0,
        },
        {
          chave: 'selecionar',
          Icone: CheckSquare,
          texto: 'Selecionar',
          acao: () => alternarSelecao(ticket.id),
        },
        {
          chave: 'arquivar',
          Icone: arquivado ? ArchiveRestore : Archive,
          texto: arquivado ? 'Desarquivar' : 'Arquivar',
          acao: () => onArquivar(ticket.id, !arquivado),
        },
        {
          chave: 'silenciar',
          Icone: ticket.muted ? Bell : BellOff,
          texto: ticket.muted ? 'Reativar avisos' : 'Silenciar',
          acao: () => onSilenciar(ticket.id, !ticket.muted),
        },
        {
          chave: 'reabrir',
          Icone: RotateCcw,
          texto: 'Reabrir atendimento',
          acao: () => onReabrir(ticket.id),
          esconder: !fechado,
        },
        {
          chave: 'fechar',
          Icone: CheckCircle2,
          texto: 'Resolver atendimento',
          acao: () => onFecharTicket(ticket.id),
          esconder: fechado,
          perigo: true,
        },
      ].filter((i) => !i.esconder),
    });
  }

  async function iniciar(chave, alvo) {
    setAbrindo(chave);
    try {
      await onIniciarConversa(alvo);
    } finally {
      setAbrindo(null);
    }
  }

  /**
   * Número digitado que ainda não é contacto nenhum. Só aparece se não houver
   * já um contacto com esses dígitos na lista - senão a mesma pessoa surgia
   * duas vezes, uma com nome e outra sem.
   */
  const numeroNovo = useMemo(() => {
    const numero = numeroParaWhatsapp(busca);
    if (!numero || !resultados) return null;
    const conhecido = [
      ...resultados.tickets.map((t) => t.phone_number),
      ...resultados.contatos.map((c) => c.phone_number),
    ].some((p) => p === numero);
    return conhecido ? null : numero;
  }, [busca, resultados]);

  const emBusca = resultados !== null;
  const semResultado =
    emBusca && !numeroNovo && resultados.tickets.length === 0 && resultados.contatos.length === 0;

  return (
    <div className="flex h-full flex-col bg-surface">
      {/* Substitui o cabeçalho enquanto há seleção, como no WhatsApp: o que
          importa nesse momento é quantas e o que fazer com elas. */}
      {modoSelecao && (
        <div className="flex shrink-0 items-center gap-1 border-b border-border bg-accent/10 px-1 py-1.5 lg:px-3">
          <button
            onClick={limparSelecao}
            aria-label="Cancelar seleção"
            className="toque rounded-lg p-1.5 text-muted hover:bg-surface-2"
          >
            <X size={18} />
          </button>
          <span className="flex-1 text-sm font-bold">
            {selecionados.size} selecionada{selecionados.size > 1 ? 's' : ''}
          </span>
          <button
            onClick={arquivarSelecionados}
            disabled={arquivandoLote}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {arquivandoLote ? (
              <Loader2 size={14} className="animate-spin" />
            ) : desarquivando ? (
              <ArchiveRestore size={14} />
            ) : (
              <Archive size={14} />
            )}
            {desarquivando ? 'Desarquivar' : 'Arquivar'}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2.5 px-3 pb-2.5 pt-3 lg:gap-3.5 lg:px-5 lg:pb-3.5 lg:pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="hidden text-2xs font-semibold tracking-[.32em] text-muted lg:block">
              C A J U P A R
            </div>
            <div className="text-lg font-extrabold tracking-[-.02em] lg:text-xl">Atendimento</div>
          </div>
          <div
            className={cn(
              'flex shrink-0 items-center gap-[7px] rounded-full p-1.5 text-xs font-semibold lg:px-2.5',
              ligado ? 'bg-success/[.08] text-success' : 'bg-warning/[.08] text-warning',
            )}
          >
            <span
              className={cn(
                'h-[7px] w-[7px] rounded-full',
                ligado
                  ? 'bg-success shadow-[0_0_0_3px_color-mix(in_srgb,var(--success)_18%,transparent)]'
                  : 'bg-warning',
              )}
            />
            <span className="hidden lg:inline">{ligado ? 'Em tempo real' : 'Reconectando'}</span>
          </div>
        </div>

        <div className="flex h-[42px] items-center gap-2.5 rounded-md border border-border bg-surface-2 px-3.5 focus-within:border-accent/50">
          {buscando ? (
            <Loader2 size={16} className="shrink-0 animate-spin text-accent" />
          ) : (
            <Search size={16} className="shrink-0 text-muted" />
          )}
          <input
            ref={campoBusca}
            type="search"
            value={busca}
            onChange={(e) => onBusca(e.target.value)}
            placeholder="Buscar conversa, contato ou número"
            className="min-w-0 flex-1 border-0 bg-transparent text-base outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
          />
          {busca ? (
            <button onClick={() => onBusca('')} aria-label="Limpar busca">
              <X size={14} className="text-muted hover:text-text" />
            </button>
          ) : (
            <span className="hidden shrink-0 rounded border border-border-input/40 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted lg:inline">
              ⌘K
            </span>
          )}
        </div>

        <div className="-mx-3 flex items-center gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0 [&::-webkit-scrollbar]:hidden">
          {ABAS.map((aba) => {
            const ativo = filtro === aba.key;
            const n = aba.contador ? contadores[aba.contador] : null;
            return (
              <button
                key={aba.key}
                onClick={() => onFiltro(aba.key)}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-[7px] rounded-full border px-3 text-sm font-semibold',
                  ativo
                    ? 'border-text bg-text text-bg'
                    : 'border-border-input/40 bg-transparent text-text/80 hover:border-border-input',
                )}
              >
                {aba.label}
                {n > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums',
                      ativo ? 'bg-bg text-accent-soft' : 'bg-text/[.07] text-muted',
                    )}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
          <button
            onClick={onRecarregar}
            title="Atualizar"
            className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-text/5 hover:text-text"
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="h-px bg-border" />

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-2">
        {/* Em busca a lista muda de natureza: deixa de ser a aba e passa a ser
            o que foi encontrado no servidor - conversas de qualquer aba, mais
            os contactos com quem ainda não se falou. */}
        {emBusca ? (
          <>
            {resultados.tickets.length > 0 && (
              <>
                <Secao texto="Conversas" />
                {resultados.tickets.map((t) => (
                  <TicketItem
                    key={t.id}
                    ticket={t}
                    ativo={t.id === selecionadoId}
                    onAbrir={onAbrir}
                    onMenuContexto={abrirMenu}
                  />
                ))}
              </>
            )}

            {(resultados.contatos.length > 0 || numeroNovo) && (
              <>
                <Secao texto="Falar com" />
                {numeroNovo && (
                  <LinhaContacto
                    nome={null}
                    numero={numeroNovo}
                    aguardar={abrindo === numeroNovo}
                    onClick={() => iniciar(numeroNovo, { phone: numeroNovo })}
                  />
                )}
                {resultados.contatos.map((c) => (
                  <LinhaContacto
                    key={c.id}
                    nome={c.name}
                    numero={c.phone_number}
                    foto={c.contact_avatar}
                    aguardar={abrindo === c.id}
                    onClick={() => iniciar(c.id, { contactId: c.id })}
                  />
                ))}
              </>
            )}

            {semResultado && (
              <div className="px-5 py-12 text-center text-sm text-muted">
                Nada encontrado. Para falar com um número novo, digite-o com DDD.
              </div>
            )}
          </>
        ) : carregando && tickets.length === 0 ? (
          <InboxSkeleton />
        ) : tickets.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-muted">{VAZIO[filtro]}</div>
        ) : (
          tickets.map((t, i) => (
            <div
              key={t.id}
              className="animate-slide-up"
              // Escalonado só nos primeiros: o resto entra de imediato para a
              // lista não "escorrer" quando tem 200 conversas.
              style={{ animationDelay: `${Math.min(i, 8) * 25}ms` }}
            >
              <TicketItem
                ticket={t}
                ativo={t.id === selecionadoId}
                onAbrir={onAbrir}
                onMenuContexto={abrirMenu}
                modoSelecao={modoSelecao}
                selecionado={selecionados.has(t.id)}
                onAlternarSelecao={alternarSelecao}
                onIniciarSelecao={alternarSelecao}
              />
            </div>
          ))
        )}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} itens={menu.itens} onFechar={() => setMenu(null)} />
      )}
    </div>
  );
}
