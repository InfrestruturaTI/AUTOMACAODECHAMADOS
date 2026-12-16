/**
 * Junta classes ignorando falsy - deixa escrever `cn('base', ativo && 'x')`
 * sem encher o JSX de ternario com string vazia.
 */
export function cn(...parts) {
  return parts.filter(Boolean).join(' ');
}
