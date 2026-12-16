import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { copiarImagem, podeCopiarImagem } from '../lib/clipboard';

/** Imagem em tamanho real, por cima de tudo. Fecha no Esc ou no clique fora. */
export default function MediaViewer({ url, onFechar }) {
  // 'pronto' | 'copiando' | 'copiado' | mensagem de erro
  const [copia, setCopia] = useState('pronto');

  useEffect(() => {
    const aoTeclar = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [onFechar]);

  // Imagem nova, confirmação velha: sem isto o "Copiado" ficava colado ao
  // abrir a foto seguinte.
  useEffect(() => setCopia('pronto'), [url]);

  if (!url) return null;

  async function copiar(e) {
    e.stopPropagation();
    setCopia('copiando');
    try {
      await copiarImagem(url);
      setCopia('copiado');
      setTimeout(() => setCopia('pronto'), 1800);
    } catch (err) {
      setCopia(err.message);
    }
  }

  return (
    <div
      onClick={onFechar}
      // Trata o próprio Esc - a conversa por baixo não deve fechar junto.
      data-camada="imagem"
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/85 p-4"
    >
      <img
        src={url}
        alt=""
        onClick={(e) => e.stopPropagation()}
        className="max-h-full max-w-full rounded-lg object-contain"
      />

      <div className="absolute right-3 top-3 flex gap-2">
        {podeCopiarImagem() && (
          <button
            onClick={copiar}
            disabled={copia === 'copiando'}
            title="Copiar imagem"
            aria-label="Copiar imagem"
            className="toque rounded-lg bg-black/40 p-2 text-white transition hover:bg-on-accent/25 disabled:opacity-60"
          >
            {copia === 'copiado' ? <Check size={17} /> : <Copy size={17} />}
          </button>
        )}
        <a
          href={url}
          download
          onClick={(e) => e.stopPropagation()}
          title="Baixar"
          className="toque rounded-lg bg-black/40 p-2 text-white transition hover:bg-on-accent/25"
        >
          <Download size={17} />
        </a>
        <button
          onClick={onFechar}
          title="Fechar"
          aria-label="Fechar"
          className="toque rounded-lg bg-black/40 p-2 text-white transition hover:bg-on-accent/25"
        >
          <X size={17} />
        </button>
      </div>

      {copia !== 'pronto' && copia !== 'copiando' && (
        <p
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-6 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-semibold text-white"
        >
          {copia === 'copiado' ? 'Imagem copiada' : copia}
        </p>
      )}
    </div>
  );
}
