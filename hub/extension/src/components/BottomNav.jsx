import {
  CalendarDays,
  MessageCircle,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { cn } from '../lib/cn';

/**
 * Navegação de baixo, para celular.
 *
 * O rail lateral de 68px é fixo e come 19% da largura de uma tela de 360px -
 * numa conversa isso é a diferença entre ler e não ler. No celular a
 * navegação desce para baixo, que além de devolver a largura é onde o polegar
 * alcança.
 *
 * `pb-[env(safe-area-inset-bottom)]` evita que o iPhone esconda a barra atrás
 * do indicador de início.
 */
const ITENS = [
  { chave: null, icone: MessageCircle, titulo: 'Conversas' },
  { chave: 'eventos', icone: CalendarDays, titulo: 'Eventos' },
  { chave: 'equipe', icone: Users, titulo: 'Equipe' },
  { chave: 'certificados', icone: ShieldCheck, titulo: 'Certificados' },
  { chave: 'definicoes', icone: Settings, titulo: 'Configurações' },
];

export default function BottomNav({ ecra, onIrPara }) {
  return (
    <nav className="flex shrink-0 border-t border-border bg-rail pb-[env(safe-area-inset-bottom)] lg:hidden">
      {ITENS.map(({ chave, icone: Icone, titulo, desativado }) => {
        const ativo = ecra === chave;
        return (
          <button
            key={titulo}
            onClick={() => onIrPara(chave)}
            disabled={desativado}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-semibold',
              ativo ? 'text-accent' : 'text-muted',
              desativado && 'opacity-35',
            )}
          >
            <Icone size={19} />
            {titulo}
          </button>
        );
      })}
    </nav>
  );
}
