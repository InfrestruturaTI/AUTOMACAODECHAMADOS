import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getStatus,
  setStatus,
  getCalls,
  subscribeToStream,
  getMe,
  logout,
  getUsers,
  getChamadosAbertos,
  finalizarChamados,
  getBroadcast,
  getTablets,
  getPlantao,
  getGruposMensagem,
  UnauthorizedError,
} from '../api';
import {
  IGNORED_STATUSES,
  PAUSE_TYPES,
  buildStats,
  isInArea,
  matchesQuery,
  matchesStatus,
} from '../lib/calls';

const DURACAO_DESTAQUE = 2000;

/**
 * Todo o estado do painel num lugar so - os componentes de `dashboard/` sao
 * de apresentacao e recebem tudo por props. Quem decide o que acontece quando
 * a sessao cai e o `onUnauthorized` vindo do App.
 */
export function useDashboard({ onUnauthorized }) {
  const [chamadosEnabled, setChamadosEnabled] = useState(true);
  const [pausasEnabled, setPausasEnabled] = useState(true);
  const [togglingChamados, setTogglingChamados] = useState(false);
  const [togglingPausas, setTogglingPausas] = useState(false);
  const [calls, setCalls] = useState([]);
  const [connected, setConnected] = useState(false);
  const [area, setArea] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busca, setBusca] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [waha, setWaha] = useState(null);
  const [responsaveis, setResponsaveis] = useState([]);
  const [limites, setLimites] = useState({ min: 1, max: 2 });

  // Ids que acabaram de chegar pelo SSE - usados so pro flash de destaque.
  const [novosIds, setNovosIds] = useState(() => new Set());
  const timersDestaque = useRef([]);

  // Qual acao do menu esta buscando dados (null = nenhuma).
  const [carregandoAcao, setCarregandoAcao] = useState(null);

  const [modalAberto, setModalAberto] = useState(false);
  const [users, setUsers] = useState([]);
  const [abertos, setAbertos] = useState(null);

  const [broadcastAberto, setBroadcastAberto] = useState(false);
  const [broadcastDados, setBroadcastDados] = useState(null);

  const [tabletsAberto, setTabletsAberto] = useState(false);
  const [tabletsDados, setTabletsDados] = useState(null);

  const [mensagemAberta, setMensagemAberta] = useState(false);
  const [mensagemDados, setMensagemDados] = useState(null);

  // Abertura e encerramento compartilham o mesmo modal - `plantaoTipo` diz
  // qual dos dois esta aberto.
  const [plantaoTipo, setPlantaoTipo] = useState(null);
  const [plantaoDados, setPlantaoDados] = useState(null);

  /**
   * Toda acao do menu segue o mesmo roteiro: marca como carregando, busca os
   * dados, abre o modal; 401 volta pro login e o resto vira faixa de erro.
   */
  const executarAcao = useCallback(
    async (chave, carregar, aoConcluir) => {
      setCarregandoAcao(chave);
      setErrorMsg(null);
      try {
        aoConcluir(await carregar());
      } catch (err) {
        if (err instanceof UnauthorizedError) return onUnauthorized();
        setErrorMsg(err.message);
      } finally {
        setCarregandoAcao(null);
      }
    },
    [onUnauthorized]
  );

  /**
   * Usuarios e chamados abertos sao carregados so na hora de abrir o modal -
   * as duas chamadas batem no Supabase, nao vale pagar isso no load do painel.
   */
  const abrirFinalizar = useCallback(
    () =>
      executarAcao(
        'finalizar',
        () => Promise.all([getUsers(), getChamadosAbertos()]),
        ([u, a]) => {
          setUsers(u.users);
          setLimites({ min: u.min, max: u.max });
          setAbertos(a);
          setModalAberto(true);
        }
      ),
    [executarAcao]
  );

  const abrirBroadcast = useCallback(
    () =>
      executarAcao('despausas', getBroadcast, (dados) => {
        setBroadcastDados(dados);
        setBroadcastAberto(true);
      }),
    [executarAcao]
  );

  const abrirTablets = useCallback(
    () =>
      executarAcao('tablets', getTablets, (dados) => {
        setTabletsDados(dados);
        setTabletsAberto(true);
      }),
    [executarAcao]
  );

  const abrirMensagem = useCallback(
    () =>
      executarAcao('mensagem', getGruposMensagem, (dados) => {
        setMensagemDados(dados);
        setMensagemAberta(true);
      }),
    [executarAcao]
  );

  const abrirPlantao = useCallback(
    (tipo) =>
      executarAcao(
        tipo,
        () => getPlantao(tipo),
        (dados) => {
          setPlantaoDados(dados);
          setPlantaoTipo(tipo);
        }
      ),
    [executarAcao]
  );

  const confirmarFinalizacao = useCallback(async (ids, motivos) => {
    const resultado = await finalizarChamados(ids, motivos);
    setResponsaveis(ids);
    // A lista de abertos acabou de mudar - recarrega pro proximo abrir do modal.
    setAbertos(await getChamadosAbertos().catch(() => ({ total: 0, chamados: [] })));
    return resultado;
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [statusRes, callsRes] = await Promise.all([getStatus(), getCalls(150)]);
      setChamadosEnabled(statusRes.chamados);
      setPausasEnabled(statusRes.pausas);
      setWaha(statusRes.waha ?? null);
      setResponsaveis(statusRes.responsaveis ?? []);
      if (statusRes.limitesResponsaveis) setLimites(statusRes.limitesResponsaveis);
      setCalls(callsRes.calls);
    } catch (err) {
      if (err instanceof UnauthorizedError) return onUnauthorized();
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const destacar = useCallback((id) => {
    setNovosIds((prev) => new Set(prev).add(id));
    const timer = setTimeout(() => {
      setNovosIds((prev) => {
        const proximo = new Set(prev);
        proximo.delete(id);
        return proximo;
      });
    }, DURACAO_DESTAQUE);
    timersDestaque.current.push(timer);
  }, []);

  useEffect(() => () => timersDestaque.current.forEach(clearTimeout), []);

  useEffect(() => {
    const unsubscribe = subscribeToStream({
      onCall: (entry) => {
        setCalls((prev) => [entry, ...prev].slice(0, 200));
        destacar(entry.id);
      },
      onStatus: (state) => {
        setChamadosEnabled(state.chamados);
        setPausasEnabled(state.pausas);
        if (state.waha) setWaha(state.waha);
        if (state.responsaveis) setResponsaveis(state.responsaveis);
      },
      onOpen: () => setConnected(true),
      onError: async () => {
        setConnected(false);
        // O EventSource reconecta sozinho, mas se a sessao expirou ele ficaria
        // tentando pra sempre contra um 401 - nesse caso volta pro login.
        try {
          const { authenticated } = await getMe();
          if (!authenticated) onUnauthorized();
        } catch {
          // Falha de rede: deixa o EventSource tentar de novo.
        }
      },
    });
    return unsubscribe;
  }, [onUnauthorized, destacar]);

  const handleLogout = useCallback(async () => {
    await logout().catch(() => {});
    onUnauthorized();
  }, [onUnauthorized]);

  const updateStatus = useCallback(
    async (partial, setToggling, errorLabel) => {
      setToggling(true);
      try {
        const state = await setStatus(partial);
        setChamadosEnabled(state.chamados);
        setPausasEnabled(state.pausas);
      } catch (err) {
        if (err instanceof UnauthorizedError) return onUnauthorized();
        setErrorMsg(`${errorLabel}: ${err.message}`);
      } finally {
        setToggling(false);
      }
    },
    [onUnauthorized]
  );

  const handleToggleChamados = useCallback(
    () => updateStatus({ chamados: !chamadosEnabled }, setTogglingChamados, 'Não foi possível atualizar os chamados'),
    [updateStatus, chamadosEnabled]
  );

  const handleTogglePausas = useCallback(
    () => updateStatus({ pausas: !pausasEnabled }, setTogglingPausas, 'Não foi possível atualizar as pausas'),
    [updateStatus, pausasEnabled]
  );

  const areaCalls = useMemo(() => calls.filter((c) => isInArea(c, area)), [calls, area]);
  const stats = useMemo(() => buildStats(areaCalls, area), [areaCalls, area]);

  const visibleCalls = useMemo(
    () => areaCalls.filter((c) => matchesStatus(c, statusFilter) && matchesQuery(c, busca)),
    [areaCalls, statusFilter, busca]
  );

  // Contadores por area pra mostrar direto na aba, sem precisar clicar.
  const areaCounts = useMemo(
    () => ({
      all: calls.length,
      chamados: calls.filter((c) => c.type === 'SUPORTE').length,
      pausas: calls.filter((c) => PAUSE_TYPES.includes(c.type)).length,
    }),
    [calls]
  );

  // Contadores dos filtros de status, ja respeitando a aba e a busca.
  const statusCounts = useMemo(() => {
    const base = areaCalls.filter((c) => matchesQuery(c, busca));
    return {
      all: base.length,
      processed: base.filter((c) => c.status === 'processed').length,
      error: base.filter((c) => c.status === 'error').length,
      ignored: base.filter((c) => IGNORED_STATUSES.includes(c.status)).length,
    };
  }, [areaCalls, busca]);

  return {
    // leitura
    calls,
    areaCalls,
    visibleCalls,
    stats,
    areaCounts,
    statusCounts,
    novosIds,
    connected,
    loading,
    errorMsg,
    waha,
    area,
    statusFilter,
    busca,
    chamadosEnabled,
    pausasEnabled,
    togglingChamados,
    togglingPausas,
    carregandoAcao,
    // modais
    modais: {
      finalizar: { aberto: modalAberto, fechar: () => setModalAberto(false), users, abertos, limites, responsaveis, confirmar: confirmarFinalizacao },
      broadcast: { aberto: broadcastAberto, fechar: () => setBroadcastAberto(false), dados: broadcastDados },
      tablets: { aberto: tabletsAberto, fechar: () => setTabletsAberto(false), dados: tabletsDados },
      mensagem: { aberto: mensagemAberta, fechar: () => setMensagemAberta(false), dados: mensagemDados },
      plantao: { tipo: plantaoTipo, fechar: () => setPlantaoTipo(null), dados: plantaoDados },
    },
    // acoes
    acoes: {
      onMensagem: abrirMensagem,
      onAbrirPlantao: () => abrirPlantao('abrir'),
      onEncerrarPlantao: () => abrirPlantao('encerrar'),
      onDespausas: abrirBroadcast,
      onTablets: abrirTablets,
      onFinalizar: abrirFinalizar,
    },
    setArea,
    setStatusFilter,
    setBusca,
    setErrorMsg,
    loadInitial,
    handleLogout,
    handleToggleChamados,
    handleTogglePausas,
  };
}
