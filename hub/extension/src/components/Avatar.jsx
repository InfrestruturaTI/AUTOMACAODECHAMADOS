import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { urlDeMedia } from '../api/client';
import { cn } from '../lib/cn';
import { corAvatar, iniciais } from '../lib/format';

/**
 * Cara de um contacto, grupo ou participante.
 *
 * A foto é opcional de propósito: ela chega em segundo plano (ver
 * avatarService) e muita gente não tem nenhuma. Até lá - e sempre que a
 * imagem falhar - ficam as iniciais coloridas, que é melhor do que um buraco
 * cinzento na lista.
 */
export default function Avatar({ nome, chave, foto = null, size = 38, grupo = false }) {
  const src = urlDeMedia(foto);
  const [quebrada, setQuebrada] = useState(false);

  // A mesma posição da lista é reaproveitada por outra conversa quando se
  // muda de aba; sem isto, uma foto que falhou deixava a seguinte sem imagem.
  useEffect(() => setQuebrada(false), [src]);

  if (src && !quebrada) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setQuebrada(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full bg-surface-2 object-cover"
      />
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white', // Grupo fica cinza de propósito: separa de relance a conversa 1:1,
        // que é o que este painel existe para atender.
        grupo ? 'from-muted to-muted' : corAvatar(chave ?? nome),
      )}
      aria-hidden="true"
    >
      {grupo ? <Users size={Math.round(size * 0.45)} /> : iniciais(nome, '#')}
    </span>
  );
}
