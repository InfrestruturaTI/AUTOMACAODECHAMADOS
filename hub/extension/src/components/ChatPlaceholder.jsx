import { MessagesSquare } from 'lucide-react';

/**
 * Ocupa a coluna da direita no modo de aba, quando nenhuma conversa esta
 * aberta. No Side Panel nunca aparece - la a lista e a conversa dividem o
 * mesmo espaco e uma esconde a outra.
 */
export default function ChatPlaceholder() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 tela-conversa px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-on-accent opacity-80">
        <MessagesSquare size={30} />
      </div>
      <p className="text-sm font-bold">Atendimento Caju</p>
      <p className="max-w-xs text-xs leading-relaxed text-muted">
        Escolha uma conversa à esquerda para ler e responder. As novas chegam sozinhas, sem
        atualizar a página.
      </p>
    </div>
  );
}
