import { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn';

/**
 * Seletor de emoji.
 *
 * Lista própria e curta em vez de uma biblioteca: o CSP do Manifest V3
 * bloqueia recursos externos (as bibliotecas populares buscam folhas de
 * sprites de um CDN), e um pacote completo com milhares de emojis pesaria
 * mais do que toda a aplicação. Estes são os que uma equipe de atendimento
 * usa de fato.
 */
const GRUPOS = [
  {
    nome: 'Frequentes',
    emojis: ['👍', '🙏', '✅', '❌', '⚠️', '👀', '🔥', '🎉', '❤️', '😂', '🙂', '😅'],
  },
  {
    nome: 'Rostos',
    emojis: [
      '😀',
      '😃',
      '😄',
      '😁',
      '😊',
      '🙂',
      '😉',
      '😍',
      '😘',
      '🤗',
      '🤔',
      '😐',
      '😴',
      '😥',
      '😢',
      '😭',
      '😤',
      '😠',
      '😱',
      '🤝',
    ],
  },
  {
    nome: 'Gestos',
    emojis: ['👍', '👎', '👏', '🙌', '🤲', '🙏', '💪', '✌️', '👌', '🤞', '👋', '☝️'],
  },
  {
    nome: 'Trabalho',
    emojis: [
      '📌',
      '📍',
      '📅',
      '⏰',
      '⌛',
      '📄',
      '📎',
      '📷',
      '📦',
      '🧾',
      '💰',
      '🏪',
      '🍔',
      '🍟',
      '🥤',
      '🚚',
      '🔧',
      '🔌',
      '💡',
      '📶',
    ],
  },
  {
    nome: 'Sinais',
    emojis: ['✅', '☑️', '❌', '⚠️', '🚨', '🔴', '🟡', '🟢', '⭐', '❗', '❓', '➡️'],
  },
];

export default function EmojiPicker({ onEscolher, onFechar }) {
  const [grupo, setGrupo] = useState(0);
  const ref = useRef(null);

  useEffect(() => {
    // Só fecha no clique FORA - sem esta verificação o mousedown no próprio
    // emoji desmontava o painel antes do clique disparar.
    const fora = (e) => {
      if (!ref.current?.contains(e.target)) onFechar();
    };
    const tecla = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [onFechar]);

  return (
    <div
      ref={ref}
      // Trata o próprio Esc - a conversa por baixo não deve fechar junto.
      data-camada="emoji"
      className="absolute bottom-[calc(100%+8px)] left-0 z-30 w-[min(300px,calc(100vw-24px))] origin-bottom-left animate-pop-in rounded-lg border border-border bg-surface p-2 shadow-pop"
    >
      <div className="mb-2 flex gap-1 overflow-x-auto">
        {GRUPOS.map((g, i) => (
          <button
            key={g.nome}
            type="button"
            onClick={() => setGrupo(i)}
            className={cn(
              'shrink-0 rounded-md px-2 py-1 text-xs font-semibold',
              i === grupo ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-surface-2',
            )}
          >
            {g.nome}
          </button>
        ))}
      </div>

      <div className="grid max-h-[180px] grid-cols-8 gap-0.5 overflow-y-auto">
        {GRUPOS[grupo].emojis.map((e, i) => (
          <button
            key={`${e}-${i}`}
            type="button"
            onClick={() => onEscolher(e)}
            title={e}
            className="grid h-8 w-8 place-items-center rounded-md text-lg hover:bg-surface-2"
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
