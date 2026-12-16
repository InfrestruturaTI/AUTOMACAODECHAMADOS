import { Ticket, LogOut, Wrench, Pause } from 'lucide-react';
import StatusToggle from '../StatusToggle';
import { WahaPill } from '../WahaAlert';
import ActionsMenu from './ActionsMenu';
import AreaTabs from './AreaTabs';
import LiveIndicator from './LiveIndicator';
import ThemeToggle from './ThemeToggle';

export default function AppHeader({
  connected,
  waha,
  chamadosEnabled,
  pausasEnabled,
  togglingChamados,
  togglingPausas,
  onToggleChamados,
  onTogglePausas,
  acoes,
  carregandoAcao,
  onLogout,
  tema,
  area,
  areaCounts,
  onAreaChange,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/70 backdrop-blur-2xl dark:border-white/10 dark:bg-night-950/70">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-glow">
            <Ticket size={21} />
            {/* Selo verde so quando o stream esta de pe. */}
            {connected && (
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-night-950" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="truncate bg-gradient-to-r from-slate-900 to-slate-600 bg-clip-text text-lg font-black leading-tight tracking-tight text-transparent dark:from-white dark:to-slate-400 sm:text-xl">
              Painel de Chamados
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <LiveIndicator connected={connected} />
              {/* O "ao vivo" acima fala do PAINEL com o backend. Este diz se o
                  WhatsApp esta conectado - que e o que importa de verdade. */}
              <WahaPill waha={waha} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusToggle
            label={chamadosEnabled ? 'Chamados ON' : 'Chamados OFF'}
            enabled={chamadosEnabled}
            loading={togglingChamados}
            onToggle={onToggleChamados}
            icon={Wrench}
          />
          <StatusToggle
            label={pausasEnabled ? 'Pausas ON' : 'Pausas OFF'}
            enabled={pausasEnabled}
            loading={togglingPausas}
            onToggle={onTogglePausas}
            icon={Pause}
          />

          <span className="mx-0.5 hidden h-6 w-px bg-slate-200 dark:bg-white/10 sm:block" />

          <ActionsMenu acoes={acoes} carregando={carregandoAcao} />
          <ThemeToggle modo={tema.modo} onAlternar={tema.alternar} />
          <button
            onClick={onLogout}
            title="Sair do painel"
            aria-label="Sair do painel"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 text-slate-500 transition hover:border-red-300 hover:text-red-600 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:text-red-400"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <AreaTabs value={area} counts={areaCounts} onChange={onAreaChange} />
      </div>
    </header>
  );
}
