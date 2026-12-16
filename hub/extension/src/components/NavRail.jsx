import {
  BarChart3,
  CalendarDays,
  LogOut,
  MessageCircle,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { iniciais } from '../lib/format';

/**
 * Rail de navegação de 68px, do design.
 *
 * Só "Conversas" e "Equipe" existem de fato; Relatórios ainda não foi
 * construído, por isso vai desativado em vez de levar a um tela vazio -
 * botão que não faz nada é pior do que botão que se assume indisponível.
 */
function ItemRail({ icone: Icone, titulo, ativo, onClick, desativado }) {
  return (
    <button
      onClick={onClick}
      disabled={desativado}
      title={desativado ? `${titulo} (em breve)` : titulo}
      aria-label={titulo}
      aria-current={ativo ? 'page' : undefined}
      className={cn(
        'relative grid h-11 w-11 place-items-center rounded-lg',
        ativo ? 'bg-accent/[.12] text-accent' : 'text-muted hover:bg-text/5 hover:text-text',
        desativado && 'cursor-not-allowed opacity-35 hover:bg-transparent hover:text-muted',
      )}
    >
      <Icone size={20} />
      {/* Marcador que sai para fora do botão, como no design. */}
      {ativo && <span className="absolute -left-3 top-3 h-5 w-[3px] rounded-[3px] bg-[#FF7A1A]" />}
    </button>
  );
}

export default function NavRail({ ecra, onIrPara, usuario, ligado, onSair }) {
  return (
    <nav className="hidden w-[68px] flex-none flex-col items-center gap-1.5 border-r border-border bg-rail py-4 lg:flex">
      <div className="mb-[18px] grid h-10 w-10 place-items-center rounded-xl bg-caju text-[17px] font-extrabold tracking-[-.02em] text-[#0A0A0A]">
        CJ
      </div>

      <ItemRail
        icone={MessageCircle}
        titulo="Conversas"
        ativo={ecra === null}
        onClick={() => onIrPara(null)}
      />
      <ItemRail
        icone={CalendarDays}
        titulo="Eventos"
        ativo={ecra === 'eventos'}
        onClick={() => onIrPara('eventos')}
      />
      <ItemRail
        icone={Users}
        titulo="Equipe"
        ativo={ecra === 'equipe'}
        onClick={() => onIrPara('equipe')}
      />
      <ItemRail
        icone={ShieldCheck}
        titulo="Certificados"
        ativo={ecra === 'certificados'}
        onClick={() => onIrPara('certificados')}
      />
      <ItemRail icone={BarChart3} titulo="Relatórios" desativado />

      <div className="flex-1" />

      <ItemRail
        icone={Settings}
        titulo="Configurações"
        ativo={ecra === 'definicoes'}
        onClick={() => onIrPara('definicoes')}
      />
      <ItemRail icone={LogOut} titulo="Sair" onClick={onSair} />

      <div className="relative mt-1.5">
        <div
          title={usuario?.name}
          className="grid h-9 w-9 place-items-center rounded-full bg-[#2A2420] text-sm font-bold text-accent-soft"
        >
          {iniciais(usuario?.name, 'EU')}
        </div>
        {/* Ponto de presença: verde quando o tempo real está de pé. */}
        <span
          title={ligado ? 'Em tempo real' : 'Reconectando'}
          className={cn(
            'absolute -bottom-px -right-px h-[11px] w-[11px] rounded-full border-2 border-rail',
            ligado ? 'bg-[#3DDC84]' : 'bg-warning',
          )}
        />
      </div>
    </nav>
  );
}
