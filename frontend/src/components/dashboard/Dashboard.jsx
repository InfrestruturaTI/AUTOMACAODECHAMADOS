import { useDashboard } from '../../hooks/useDashboard';
import { vazioPorArea } from '../../lib/calls';
import WahaAlert from '../WahaAlert';
import AppHeader from './AppHeader';
import CallsTable from './CallsTable';
import ErrorBanner from './ErrorBanner';
import FiltersBar from './FiltersBar';
import ModalsHost from './ModalsHost';
import StatsGrid from './StatsGrid';

// `tema` vem do App porque a tela de login tambem precisa dele - o hook e a
// unica coisa que escreve a classe no <html>, entao so pode existir uma vez.
export default function Dashboard({ onUnauthorized, tema }) {
  const d = useDashboard({ onUnauthorized });

  return (
    <div className="min-h-screen">
      <AppHeader
        connected={d.connected}
        waha={d.waha}
        chamadosEnabled={d.chamadosEnabled}
        pausasEnabled={d.pausasEnabled}
        togglingChamados={d.togglingChamados}
        togglingPausas={d.togglingPausas}
        onToggleChamados={d.handleToggleChamados}
        onTogglePausas={d.handleTogglePausas}
        acoes={d.acoes}
        carregandoAcao={d.carregandoAcao}
        onLogout={d.handleLogout}
        tema={tema}
        area={d.area}
        areaCounts={d.areaCounts}
        onAreaChange={d.setArea}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Sessao do WhatsApp caida = nenhuma mensagem chegando. Vem antes de
            tudo porque, sem isso, o painel parecia normal (os toggles seguem
            "ativados") enquanto a automacao estava muda. */}
        <WahaAlert waha={d.waha} />

        <ModalsHost modais={d.modais} />

        <ErrorBanner mensagem={d.errorMsg} onFechar={() => d.setErrorMsg(null)} />

        <StatsGrid stats={d.stats} total={d.areaCalls.length} />

        <FiltersBar
          statusFilter={d.statusFilter}
          onStatusChange={d.setStatusFilter}
          contagens={d.statusCounts}
          busca={d.busca}
          onBuscaChange={d.setBusca}
          loading={d.loading}
          onRecarregar={d.loadInitial}
        />

        <CallsTable
          calls={d.visibleCalls}
          loading={d.loading}
          vazio={vazioPorArea(d.area, d.busca.trim().length > 0)}
          novosIds={d.novosIds}
          onRecarregar={d.loadInitial}
        />

        {!d.loading && d.visibleCalls.length > 0 && (
          <p className="mt-3 text-center text-xs text-slate-400">
            Mostrando <strong className="font-semibold text-slate-600 dark:text-slate-300">{d.visibleCalls.length}</strong>{' '}
            de {d.areaCalls.length} mensagens
            {d.area !== 'all' && ' nesta aba'}
          </p>
        )}
      </main>
    </div>
  );
}
