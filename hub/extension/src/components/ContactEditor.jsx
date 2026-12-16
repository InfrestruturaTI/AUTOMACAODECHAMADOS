import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react'; /**
 * Edicao rapida da ficha do contacto, embutida no cabecalho da conversa.
 *
 * O nome gravado aqui ganha do pushName do WhatsApp para sempre (ver
 * contactService.upsert) - e como se corrige um apelido de perfil para algo
 * util, tipo "Joao - Loja 3".
 */
export default function ContactEditor({ ticket, onSalvar, onFechar }) {
  const [nome, setNome] = useState(ticket.contact_name ?? '');
  const [tags, setTags] = useState((ticket.contact_tags ?? []).join(', '));
  const [guardando, setGuardando] = useState(false);

  async function salvar(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      await onSalvar({
        name: nome.trim() || null,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onFechar();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      onSubmit={salvar}
      className="animate-slide-up border-b border-border bg-surface-2 px-3 py-2.5 lg:px-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
          Ficha do contacto
        </p>
        <button type="button" onClick={onFechar} aria-label="Fechar">
          <X size={13} className="text-muted hover:text-text" />
        </button>
      </div>

      <input
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        placeholder={ticket.is_group ? 'Nome do grupo' : 'Nome do contacto'}
        autoFocus
        className="mt-2 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs outline-none transition focus:border-accent"
      />

      <input
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        placeholder="Tags separadas por vírgula (ex.: loja 3, urgente)"
        className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs outline-none transition focus:border-accent"
      />

      <div className="mt-2 flex items-center gap-2">
        <button
          type="submit"
          disabled={guardando}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[11px] font-bold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          {guardando ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
          Salvar
        </button>
        <span className="truncate font-mono text-[10px] text-muted">{ticket.phone_number}</span>
      </div>
    </form>
  );
}
