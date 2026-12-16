import { cn } from '../../lib/cn';
import { corAvatar, iniciais } from '../../lib/format';

/** Iniciais num circulo com gradiente estavel por pessoa. */
export default function Avatar({ nome, size = 36 }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-black text-white shadow-sm ring-2 ring-white/60 dark:ring-white/10',
        corAvatar(nome)
      )}
      aria-hidden="true"
    >
      {iniciais(nome)}
    </span>
  );
}
