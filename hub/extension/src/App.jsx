import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  LogOut,
  Maximize2,
  MessagesSquare,
  Settings as SettingsIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useInbox } from './hooks/useInbox';
import { cn } from './lib/cn';
import { telefone } from './lib/format';
import { NA_EXTENSAO, mostrarNotificacao, pedirPermissaoNotificacao } from './lib/plataforma';
import ChatPlaceholder from './components/ChatPlaceholder';
import BottomNav from './components/BottomNav';
import NavRail from './components/NavRail';
import ChatView from './components/ChatView';
import Eventos from './components/Eventos';
import InboxList from './components/InboxList';
import Login from './components/Login';
import Settings from './components/Settings';
import Team from './components/Team';
import Certificados from './components/Certificados';
import TransferMenu from './components/TransferMenu';

/**
 * A mesma página serve o Side Panel, a aba cheia e o site. O `?view=tab` só
 * esconde o botão de expandir quando já se está na aba - o layout em si é
 * decidido por largura (breakpoint `lg`), não por este sinalizador.
 */
const EM_ABA = new URLSearchParams(window.location.search).get('view') === 'tab';

// Servida como página web já é tela cheia - o botão de expandir só faz
// sentido dentro do Side Panel.
const MOSTRAR_EXPANDIR = NA_EXTENSAO && !EM_ABA;

function abrirEmAba() {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html?view=tab') });
}

export default function App() {
  const auth = useAuth();
  const [ecra, setEcra] = useState(null); // null | 'definicoes' | 'equipe'

  if (auth.estado === 'carregando' || !auth.config) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 size={24} className="animate-spin text-accent" />
      </div>
    );
  }

  if (auth.estado === 'anon') {
    if (ecra === 'definicoes') {
      return (
        <Settings
          config={auth.config}
          onSalvarUrl={auth.definirApiBaseUrl}
          onAlternarNotificacoes={auth.definirNotificacoes}
          onVoltar={() => setEcra(null)}
        />
      );
    }
    return (
      <Login
        onLogin={auth.login}
        apiBaseUrl={auth.config.apiBaseUrl}
        onAbrirDefinicoes={() => setEcra('definicoes')}
      />
    );
  }

  return <Painel auth={auth} ecra={ecra} onIrPara={setEcra} />;
}

function BotaoIcone({ icone: Icone, titulo, onClick, perigo }) {
  return (
    <button
      onClick={onClick}
      title={titulo}
      aria-label={titulo}
      className={cn(
        'rounded-md p-1.5 text-muted transition',
        perigo ? 'hover:bg-danger/10 hover:text-danger' : 'hover:bg-surface-2 hover:text-text',
      )}
    >
      <Icone size={16} />
    </button>
  );
}

function Painel({ auth, ecra, onIrPara }) {
  const { config, user } = auth;
  const [transferindo, setTransferindo] = useState(null);

  /**
   * Notificação do SO. Sai daqui, e não do service worker: em Manifest V3 o
   * worker é morto após ~30s ocioso e não segura o socket de forma confiável.
   * Consequência assumida: com o painel fechado não há aviso.
   */
  const notificar = useCallback(
    (ticket, message) => {
      if (!config?.notificacoes) return;
      // Grupo só notifica quando a mensagem te marca (ver MENTION_TARGETS no
      // servidor) - são centenas de mensagens por dia, e sem este filtro o
      // aviso deixaria de significar alguma coisa. Continua a subir na lista,
      // com o selo de menção (ver TicketItem), sem interromper ninguém.
      if (ticket.is_group && !message.mentioned) return;
      mostrarNotificacao({
        id: `ticket-${ticket.id}`,
        titulo: ticket.is_group
          ? `${message.author_name || 'Alguém'} marcou você em ${ticket.contact_name || 'um grupo'}`
          : ticket.contact_name || telefone(ticket.phone_number),
        corpo: message.content?.slice(0, 140) || 'Enviou um anexo',
      });
    },
    [config?.notificacoes],
  );

  // Na web o navegador exige permissão explícita; na extensão é no-op.
  useEffect(() => {
    if (config?.notificacoes) pedirPermissaoNotificacao();
  }, [config?.notificacoes]);

  const inbox = useInbox({
    config,
    utilizadorId: user?.id,
    onUnauthorized: auth.expirou,
    notificar,
  });

  // Telas laterais ocupam a área principal; o rail continua à vista.
  if (
    ecra === 'equipe' ||
    ecra === 'definicoes' ||
    ecra === 'eventos' ||
    ecra === 'certificados'
  ) {
    return (
      <div className="flex h-full bg-bg">
        <NavRail
          ecra={ecra}
          onIrPara={onIrPara}
          usuario={user}
          ligado={inbox.ligado}
          onSair={auth.logout}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            {ecra === 'eventos' ? (
              <Eventos onVoltar={() => onIrPara(null)} />
            ) : ecra === 'certificados' ? (
              <Certificados usuario={user} onVoltar={() => onIrPara(null)} />
            ) : ecra === 'equipe' ? (
              <Team usuario={user} onVoltar={() => onIrPara(null)} />
            ) : (
              <Settings
                config={config}
                onSalvarUrl={auth.definirApiBaseUrl}
                onAlternarNotificacoes={auth.definirNotificacoes}
                onVoltar={() => onIrPara(null)}
              />
            )}
          </div>
          <BottomNav ecra={ecra} onIrPara={onIrPara} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-bg">
      <NavRail
        ecra={ecra}
        onIrPara={onIrPara}
        usuario={user}
        ligado={inbox.ligado}
        onSair={auth.logout}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {inbox.erro && (
          <div className="flex items-start gap-2 border-b border-danger/30 bg-danger/10 px-3 py-2 text-sm font-medium text-danger">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1">{inbox.erro}</span>
            <button onClick={() => inbox.setErro(null)} aria-label="Fechar aviso">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Duas colunas quando há largura (aba cheia ou site), uma de cada vez
          quando não há (Side Panel, ~400px). Quem decide é o breakpoint `lg`,
          então redimensionar a janela já muda o layout sozinho. */}
        <div className="flex min-h-0 flex-1">
          <aside
            className={cn(
              'flex min-h-0 w-full flex-col border-border lg:w-[clamp(280px,30vw,384px)] lg:shrink-0 lg:border-r',
              inbox.selecionado && 'hidden lg:flex',
            )}
          >
            <InboxList
              tickets={inbox.tickets}
              filtro={inbox.filtro}
              onFiltro={inbox.setFiltro}
              contadores={inbox.contadores}
              selecionadoId={inbox.selecionadoId}
              carregando={inbox.carregando}
              ligado={inbox.ligado}
              busca={inbox.busca}
              onBusca={inbox.setBusca}
              resultados={inbox.resultados}
              buscando={inbox.buscando}
              onIniciarConversa={inbox.iniciarConversa}
              onAbrir={inbox.abrir}
              onRecarregar={inbox.recarregar}
              onArquivar={inbox.arquivar}
              onSilenciar={inbox.silenciar}
              onFecharTicket={inbox.fecharTicket}
              onReabrir={inbox.reabrir}
              onTransferir={setTransferindo}
              onFixar={inbox.fixar}
              onMarcarNaoLido={inbox.marcarNaoLido}
            />
          </aside>

          <main className={cn('min-h-0 min-w-0 flex-1', !inbox.selecionado && 'hidden lg:block')}>
            {inbox.selecionado ? (
              <ChatView
                ticket={inbox.selecionado}
                mensagens={inbox.mensagens}
                participantesConhecidos={inbox.participantes}
                carregando={inbox.carregandoConversa}
                utilizadorId={user?.id}
                onVoltar={inbox.fecharConversa}
                onEnviar={inbox.enviar}
                onNota={inbox.adicionarNota}
                onAssumir={inbox.assumir}
                onFechar={inbox.fecharTicket}
                onSalvarContacto={inbox.salvarContacto}
                onArquivar={inbox.arquivar}
                onSilenciar={inbox.silenciar}
                onReabrir={inbox.reabrir}
                aCitar={inbox.aCitar}
                onCitar={inbox.setACitar}
                onReagir={inbox.reagir}
                temAnteriores={inbox.temAnteriores}
                carregandoAnteriores={inbox.carregandoAnteriores}
                onCarregarAnteriores={inbox.carregarAnteriores}
              />
            ) : (
              <ChatPlaceholder />
            )}
          </main>
        </div>

        {/* Dentro da coluna, não ao lado dela: cá fora virava um item do
            flex em linha e ocupava metade da tela à direita da lista. */}
        {!inbox.selecionado && <BottomNav ecra={ecra} onIrPara={onIrPara} />}
      </div>

      {transferindo && (
        <TransferMenu
          ticket={transferindo}
          onTransferir={inbox.assumir}
          onFechar={() => setTransferindo(null)}
        />
      )}
    </div>
  );
}
