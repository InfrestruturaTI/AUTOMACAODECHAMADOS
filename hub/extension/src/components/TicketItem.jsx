import { useRef } from 'react';
import {
  Archive,
  AtSign,
  BellOff,
  Check,
  FileText,
  Headphones,
  Image,
  Pin,
  Tag,
  Video,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { horaOuData, telefone } from '../lib/format';
import Avatar from './Avatar';
import StatusDot from './StatusDot';

/**
 * Prévia da última mensagem. Anexo sem legenda tem texto vazio - sem este
 * mapa a conversa aparecia como "Sem mensagens" mesmo cheia de fotos.
 */
function previaDaUltima({ last_message, last_media_mimetype }) {
  if (last_message) return { texto: last_message, Icone: null };
  if (!last_media_mimetype) return { texto: 'Sem mensagens', Icone: null };

  if (last_media_mimetype.startsWith('image/')) return { texto: 'Foto', Icone: Image };
  if (last_media_mimetype.startsWith('audio/')) return { texto: 'Áudio', Icone: Headphones };
  if (last_media_mimetype.startsWith('video/')) return { texto: 'Vídeo', Icone: Video };
  return { texto: 'Documento', Icone: FileText };
}

/** Segurar meio segundo para selecionar, como no WhatsApp. */
const TOQUE_LONGO_MS = 500;

export default function TicketItem({
  ticket,
  ativo,
  onAbrir,
  onMenuContexto,
  modoSelecao = false,
  selecionado = false,
  onAlternarSelecao,
  onIniciarSelecao,
}) {
  const timer = useRef(null);
  // Sem isto, soltar o dedo depois do toque longo ABRIA a conversa: o `click`
  // do browser dispara a seguir ao `touchend` e nao sabe que ja selecionamos.
  const foiLongo = useRef(false);

  function pressionar() {
    foiLongo.current = false;
    timer.current = setTimeout(() => {
      foiLongo.current = true;
      onIniciarSelecao?.(ticket.id);
    }, TOQUE_LONGO_MS);
  }

  function soltar() {
    clearTimeout(timer.current);
  }

  function clicar() {
    if (foiLongo.current) {
      foiLongo.current = false;
      return;
    }
    if (modoSelecao) onAlternarSelecao?.(ticket.id);
    else onAbrir(ticket.id);
  }

  // Grupo sem nome ainda: o webhook não traz o nome e a busca no WAHA corre
  // em segundo plano. Até lá, mostra algo honesto em vez do id cru.
  const nome =
    ticket.contact_name || (ticket.is_group ? 'Grupo sem nome' : telefone(ticket.phone_number));
  const { texto: previa, Icone: IconePrevia } = previaDaUltima(ticket);
  // Alguém respondeu por fora do Hub e ninguém assumiu: a conversa saiu da
  // fila porque FOI atendida, mas não tem responsável - e é isso que a linha
  // precisa de dizer, em vez de um "sem atendente" que parece abandono.
  const porFora = Boolean(ticket.answered_externally_at) && !ticket.assigned_user_id;

  // Em grupo vale saber QUEM falou por último, como no WhatsApp.
  const prefixo =
    ticket.last_sender_type === 'AGENT'
      ? 'Você: '
      : ticket.is_group && ticket.last_author_name
        ? `${ticket.last_author_name}: `
        : '';

  return (
    <button
      onClick={clicar}
      onTouchStart={pressionar}
      onTouchEnd={soltar}
      onTouchMove={soltar}
      onTouchCancel={soltar}
      onContextMenu={(e) => {
        e.preventDefault();
        if (modoSelecao) return;
        onMenuContexto?.(e, ticket);
      }}
      aria-pressed={modoSelecao ? selecionado : undefined}
      className={cn(
        'flex w-full items-start gap-3 px-3 py-3 text-left lg:px-4',
        selecionado ? 'bg-accent/20' : ativo ? 'bg-accent/10' : 'hover:bg-surface-2',
        ticket.status === 'CLOSED' && 'opacity-60',
        // O toque longo nao pode disparar a selecao de texto do browser por
        // baixo - no telemovel ficava com meia conversa realcada a azul.
        'select-none',
      )}
    >
      {modoSelecao ? (
        <span
          className={cn(
            'mt-0.5 flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border-2 transition',
            selecionado ? 'border-accent bg-accent text-white' : 'border-border text-transparent',
          )}
        >
          <Check size={20} />
        </span>
      ) : (
        <Avatar
          nome={ticket.contact_name}
          chave={ticket.phone_number}
          foto={ticket.contact_avatar}
          size={38}
          grupo={ticket.is_group}
        />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{nome}</p>
          <span
            className={cn(
              'shrink-0 text-xs tabular-nums',
              ticket.unread_count > 0 ? 'font-semibold text-accent' : 'text-muted',
            )}
          >
            {horaOuData(ticket.last_message_at)}
          </span>
        </div>

        <div className="mt-0.5 flex items-center gap-1.5">
          <p className="flex min-w-0 flex-1 items-center gap-1 text-sm text-muted">
            {IconePrevia && <IconePrevia size={12} className="shrink-0" />}
            <span className="truncate">
              {prefixo && <span className="opacity-70">{prefixo}</span>}
              {previa}
            </span>
          </p>
          {ticket.pinned_at && <Pin size={12} className="shrink-0 text-muted" />}
          {ticket.muted && <BellOff size={12} className="shrink-0 text-muted" />}
          {ticket.archived_at && <Archive size={12} className="shrink-0 text-muted" />}
          {/* Em grupo, o contador de não lidas sozinho não diz se alguma delas
              te marcou - e é exatamente isso que nunca se sabia antes. */}
          {ticket.is_group && ticket.unread_mentions > 0 && (
            <span
              title="Você foi marcado nesta conversa"
              className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-accent px-1 text-white"
            >
              <AtSign size={11} strokeWidth={2.5} />
            </span>
          )}
          {ticket.unread_count > 0 && (
            <span className="min-w-[18px] shrink-0 rounded-full bg-success px-1.5 py-0.5 text-center text-xs font-bold tabular-nums text-white">
              {ticket.unread_count}
            </span>
          )}
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          <StatusDot status={ticket.status} externo={porFora} comTexto className="shrink-0" />
          <span className="min-w-0 truncate">
            {ticket.assigned_user_name
              ? ticket.assigned_user_name
              : porFora
                ? 'respondida pelo celular'
                : 'sem atendente'}
          </span>
          {ticket.contact_tags?.length > 0 && (
            <span className="hidden min-w-0 items-center gap-1 truncate lg:flex">
              <Tag size={10} className="shrink-0" />
              {ticket.contact_tags.join(', ')}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
