/**
 * Esqueleto da lista enquanto carrega.
 *
 * Substitui o spinner solto no meio do nada: mostrar a forma do que vem a
 * seguir faz a espera parecer mais curta e evita o salto do conteúdo quando
 * os dados chegam.
 */
export default function InboxSkeleton({ linhas = 7 }) {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: linhas }, (_, i) => (
        <div
          key={i}
          className="flex items-start gap-3 px-3 py-3 lg:px-4"
          // As linhas de baixo vão desvanecendo - sugere que a lista continua.
          style={{ opacity: 1 - i * 0.11 }}
        >
          <div className="skeleton h-[38px] w-[38px] shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <div className="skeleton h-3 flex-1" />
              <div className="skeleton h-2.5 w-10 shrink-0" />
            </div>
            <div className="skeleton h-2.5 w-3/4" />
            <div className="skeleton h-2 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
