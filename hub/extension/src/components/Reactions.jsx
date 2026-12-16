import { SmilePlus } from 'lucide-react';
import { cn } from '../lib/cn';

// Os seis do WhatsApp. Mais do que isto e a barra deixa de caber no balao.
const RAPIDAS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

/**
 * Barra de reação rápida, que aparece ao passar o rato sobre o balão.
 * `onAbrirMais` leva ao seletor completo de emoji.
 */
export function BarraReacoes({ onReagir, onAbrirMais, minhas }) {
  return (
    <div className="flex items-center gap-0.5 rounded-full border border-border bg-surface p-1 shadow-pop">
      {RAPIDAS.map((e) => (
        <button
          key={e}
          type="button"
          onClick={() => onReagir(e)}
          title={minhas.has(e) ? `Retirar ${e}` : `Reagir com ${e}`}
          className={cn(
            'grid h-7 w-7 place-items-center rounded-full text-base hover:scale-125',
            minhas.has(e) && 'bg-accent/20',
          )}
        >
          {e}
        </button>
      ))}
      <span className="mx-0.5 h-4 w-px bg-border" />
      <button
        type="button"
        onClick={onAbrirMais}
        title="Mais emojis"
        className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-accent"
      >
        <SmilePlus size={15} />
      </button>
    </div>
  );
}

/**
 * Selos de reação colados por baixo do balão.
 *
 * Clicar num selo que já é meu retira a minha reação - mesmo gesto do
 * WhatsApp. O `title` diz quem reagiu, que é a informação que falta quando
 * só se vê o contador.
 */
export default function Reactions({ reactions, onReagir }) {
  if (!reactions?.length) return null;

  return (
    <div className="-mt-1.5 flex flex-wrap gap-1 px-1">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          onClick={() => onReagir(r.minha ? '' : r.emoji)}
          title={`${r.quem}${r.minha ? ' · clique para retirar a sua' : ''}`}
          className={cn(
            'flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs leading-none',
            r.minha
              ? 'border-accent/50 bg-accent/15 text-accent'
              : 'border-border bg-surface text-muted hover:border-border-input',
          )}
        >
          <span className="text-sm">{r.emoji}</span>
          {r.total > 1 && <span className="font-semibold tabular-nums">{r.total}</span>}
        </button>
      ))}
    </div>
  );
}
