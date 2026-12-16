import { useEffect, useLayoutEffect, useRef, useState } from 'react'; /**
 * Menu do botao direito, posicionado no cursor.
 *
 * Depois de montado, mede-se e corrige a posicao se tiver saido do ecra -
 * no Side Panel (~400px) um menu aberto perto da margem direita ficaria
 * metade cortado.
 */
export default function ContextMenu({ x, y, itens, onFechar }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const caixa = ref.current?.getBoundingClientRect();
    if (!caixa) return;
    setPos({
      x: Math.min(x, window.innerWidth - caixa.width - 8),
      y: Math.min(y, window.innerHeight - caixa.height - 8),
    });
  }, [x, y]);

  useEffect(() => {
    // So fecha se o clique for FORA do menu. Sem esta verificacao, o
    // mousedown no proprio item desmontava o menu antes do `click` chegar a
    // disparar - o menu abria, mas nenhum botao fazia nada.
    const foraDoMenu = (e) => {
      if (!ref.current?.contains(e.target)) onFechar();
    };
    const tecla = (e) => e.key === 'Escape' && onFechar(); // `capture` no scroll: a lista rola por baixo e o menu ficaria orfao.
    document.addEventListener('mousedown', foraDoMenu);
    document.addEventListener('scroll', onFechar, true);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', foraDoMenu);
      document.removeEventListener('scroll', onFechar, true);
      document.removeEventListener('keydown', tecla);
    };
  }, [onFechar]);

  return (
    <div
      ref={ref}
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      // Trata o próprio Esc - a conversa por baixo não deve fechar junto.
      data-camada="menu"
      className="fixed z-50 w-52 origin-top-left animate-pop-in rounded-md border border-border bg-surface p-1 shadow-pop"
    >
      {itens.map(({ chave, Icone, texto, acao, perigo }) => (
        <button
          key={chave}
          onClick={() => {
            onFechar();
            acao();
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
            perigo ? 'text-danger hover:bg-danger/10' : 'hover:bg-accent/10'
          }`}
        >
          <Icone size={14} className={perigo ? 'shrink-0' : 'shrink-0 text-muted'} />
          {texto}
        </button>
      ))}
    </div>
  );
}
