import { useMemo, useState } from 'react';
import { Search, CheckSquare, Square, AlertTriangle } from 'lucide-react';

/**
 * Lista de destinos com marcacao.
 *
 * Usado pelos tres disparos do painel. A busca existe porque o caso real e
 * "todos os Nazo menos o de Goiania": digitar "nazo", marcar tudo que apareceu
 * e desmarcar um e muito mais rapido - e menos sujeito a erro - do que caçar 15
 * caixinhas numa lista.
 *
 * "Marcar todos" e "Limpar" agem sobre o que esta FILTRADO, nao sobre a lista
 * inteira. E o que torna o fluxo acima possivel; agir sobre tudo faria a busca
 * virar enfeite.
 */
export default function SeletorGrupos({ grupos, selecionados, onChange, cor = 'indigo' }) {
  const [busca, setBusca] = useState('');

  const filtrados = useMemo(() => {
    const termo = busca
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
    if (!termo) return grupos;

    return grupos.filter((g) => {
      const alvo = `${g.label ?? ''} ${(g.lojas ?? []).join(' ')}`
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase();
      return alvo.includes(termo);
    });
  }, [grupos, busca]);

  const marcados = new Set(selecionados);
  const idsFiltrados = filtrados.map((g) => g.id);
  const todosFiltradosMarcados = idsFiltrados.length > 0 && idsFiltrados.every((id) => marcados.has(id));

  function alternar(id) {
    const proximo = new Set(marcados);
    if (proximo.has(id)) proximo.delete(id);
    else proximo.add(id);
    onChange([...proximo]);
  }

  function marcarFiltrados(valor) {
    const proximo = new Set(marcados);
    for (const id of idsFiltrados) {
      if (valor) proximo.add(id);
      else proximo.delete(id);
    }
    onChange([...proximo]);
  }

  const acento = cor === 'amber' ? 'accent-amber-500' : cor === 'sky' ? 'accent-sky-500' : 'accent-indigo-500';
  const foco = cor === 'amber' ? 'focus:border-amber-400' : cor === 'sky' ? 'focus:border-sky-400' : 'focus:border-indigo-400';

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Filtrar (ex.: nazo, caminito, FB)"
            className={`w-full rounded-lg border border-slate-300/70 bg-white/70 py-1 pl-7 pr-2 text-xs outline-none transition ${foco} dark:border-slate-600/70 dark:bg-slate-800/60`}
          />
        </div>
        <button
          onClick={() => marcarFiltrados(!todosFiltradosMarcados)}
          disabled={idsFiltrados.length === 0}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300/70 px-2 py-1 text-[11px] font-semibold transition hover:bg-slate-200/60 disabled:opacity-40 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
        >
          {todosFiltradosMarcados ? <Square size={11} /> : <CheckSquare size={11} />}
          {todosFiltradosMarcados ? 'Desmarcar' : 'Marcar'}
          {busca.trim() ? ` ${idsFiltrados.length}` : ' todos'}
        </button>
      </div>

      <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200/70 bg-white/50 p-1 dark:border-slate-700/50 dark:bg-slate-800/40">
        {filtrados.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-slate-400">Nenhum grupo com &ldquo;{busca}&rdquo;.</p>
        ) : (
          filtrados.map((g) => (
            <label
              key={g.id}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 transition hover:bg-slate-200/50 dark:hover:bg-slate-700/40"
            >
              <input
                type="checkbox"
                checked={marcados.has(g.id)}
                onChange={() => alternar(g.id)}
                className={`h-3.5 w-3.5 shrink-0 ${acento}`}
              />
              <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-slate-300">
                {g.label ?? g.id}
              </span>
              {g.lojas?.length > 0 && (
                <span className="shrink-0 font-mono text-[10px] text-slate-400">{g.lojas.join(' + ')}</span>
              )}
              {g.conhecido === false && (
                <AlertTriangle size={11} className="shrink-0 text-amber-500" title="Nao encontrado na sessao" />
              )}
            </label>
          ))
        )}
      </div>

      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
        {marcados.size} de {grupos.length} marcados
        {marcados.size === 0 && <span className="text-amber-600 dark:text-amber-400"> — marque pelo menos um</span>}
      </p>
    </div>
  );
}
