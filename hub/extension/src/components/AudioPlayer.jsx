import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '../lib/cn';

function mmss(segundos) {
  if (!Number.isFinite(segundos)) return '0:00';
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Player de áudio próprio.
 *
 * O `<audio controls>` nativo não serve aqui por dois motivos: colapsa para
 * a largura mínima dentro de um balão dimensionado pelo conteúdo (virava uma
 * pílula branca com três pontos), e o Chrome desenha-o claro mesmo em tema
 * escuro. Este usa os tokens e tem largura própria.
 */
export default function AudioPlayer({ src, onErro, claro = false }) {
  const audio = useRef(null);
  const [tocando, setTocando] = useState(false);
  const [posicao, setPosicao] = useState(0);
  const [duracao, setDuracao] = useState(0);

  useEffect(() => {
    const el = audio.current;
    if (!el) return undefined;

    const aoTempo = () => setPosicao(el.currentTime);
    // `durationchange` além de `loadedmetadata`: o .ogg do WhatsApp costuma
    // chegar sem duração no cabeçalho e só a revela depois.
    const aoDuracao = () => setDuracao(el.duration);
    const aoFim = () => {
      setTocando(false);
      setPosicao(0);
    };

    el.addEventListener('timeupdate', aoTempo);
    el.addEventListener('loadedmetadata', aoDuracao);
    el.addEventListener('durationchange', aoDuracao);
    el.addEventListener('ended', aoFim);
    return () => {
      el.removeEventListener('timeupdate', aoTempo);
      el.removeEventListener('loadedmetadata', aoDuracao);
      el.removeEventListener('durationchange', aoDuracao);
      el.removeEventListener('ended', aoFim);
    };
  }, [src]);

  function alternar() {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(
        () => setTocando(true),
        () => onErro?.(),
      );
    } else {
      el.pause();
      setTocando(false);
    }
  }

  const progresso = duracao > 0 ? (posicao / duracao) * 100 : 0;

  return (
    <div className="mb-1 flex w-[min(250px,60vw)] items-center gap-2.5 lg:w-[250px]">
      <audio ref={audio} src={src} preload="metadata" onError={onErro} className="hidden" />

      <button
        onClick={alternar}
        aria-label={tocando ? 'Pausar' : 'Reproduzir'}
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-full',
          claro ? 'bg-accent text-on-accent' : 'bg-accent/15 text-accent hover:bg-accent/25',
        )}
      >
        {tocando ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
      </button>

      <div className="min-w-0 flex-1">
        <input
          type="range"
          min={0}
          max={duracao || 0}
          step="any"
          value={posicao}
          onChange={(e) => {
            const v = Number(e.target.value);
            setPosicao(v);
            if (audio.current) audio.current.currentTime = v;
          }}
          aria-label="Posição do áudio"
          className="h-1 w-full cursor-pointer appearance-none rounded-full bg-text/15 accent-[color:var(--accent)]"
          style={{
            background: `linear-gradient(to right, var(--accent) ${progresso}%, color-mix(in srgb, currentColor 18%, transparent) ${progresso}%)`,
          }}
        />
        <div className="mt-1 font-mono text-[11px] tabular-nums opacity-60">
          {mmss(posicao)} / {mmss(duracao)}
        </div>
      </div>
    </div>
  );
}
