import { useCallback, useEffect, useRef, useState } from 'react';
import { api, UnauthorizedError } from '../api/client';
import { desligar, ligar, obter } from '../api/socket';

/**
 * Abas da lista. "Todas" junta conversa privada e grupo num unico sitio,
 * como no WhatsApp Web - separar obrigava a saltar de aba o tempo todo, e
 * aqui olha-se muito para os grupos.
 *
 * `historico` e a garantia de que nada se perde de vista: traz TUDO,
 * incluindo encerradas e arquivadas. Nada e apagado em lado nenhum.
 */
// Tem de bater com o limite padrão da API (ver a rota /messages): é por a
// página ter vindo cheia que se sabe que há mais histórico atrás.
const MENSAGENS_POR_PAGINA = 200;
const ANTERIORES_POR_VEZ = 100;

const FILTROS = {
  todos: { tipo: 'todos' },
  naoLidas: { tipo: 'todos', naoLidas: true },
  fila: { tipo: 'todos', status: 'PENDING' },
  meus: { tipo: 'todos', assigned: 'me' },
  grupos: { tipo: 'grupo' },
  // "Resolvidos" do design = atendimento encerrado aqui.
  resolvidos: { tipo: 'todos', status: 'CLOSED', historico: true, arquivadas: 'todas' },
  arquivadas: { tipo: 'todos', arquivadas: 'sim', historico: true },
};

// Nada desaparece: "Resolvidos" traz as encerradas (arquivadas incluídas) e
// "Arquivadas" traz as arquivadas (encerradas incluídas). Juntas com "Todas",
// cobrem o conjunto inteiro - não há conversa que não esteja em alguma aba.

/**
 * Diz se um ticket ainda pertence a aba aberta.
 *
 * Existe porque arquivar/encerrar deixava a conversa na lista ate recarregar
 * a pagina: o painel so sabia atualizar o ticket, nunca retira-lo. Agora toda
 * atualizacao - local ou vinda do socket de outro atendente - passa por aqui.
 */
function pertenceAoFiltro(ticket, filtro, utilizadorId) {
  if (filtro === 'historico') return true;
  if (filtro === 'arquivadas') return Boolean(ticket.archived_at);
  if (filtro === 'resolvidos') return ticket.status === 'CLOSED';

  // Nas abas do dia a dia, arquivada e encerrada nao aparecem.
  if (ticket.archived_at) return false;
  if (ticket.status === 'CLOSED') return false;
  if (filtro === 'naoLidas') return ticket.unread_count > 0;
  if (filtro === 'fila') return ticket.status === 'PENDING';
  if (filtro === 'meus') return ticket.assigned_user_id === utilizadorId;
  if (filtro === 'grupos') return Boolean(ticket.is_group);
  return true;
}

/**
 * A MESMA ordem do servidor (ver ticketService.listar): fixadas no topo, da
 * mais recentemente fixada para a mais antiga, e o resto por ultima mensagem.
 *
 * Existe porque o socket so entrega o ticket que mudou: sem reordenar aqui,
 * qualquer mensagem nova ia parar ao topo da lista e empurrava para baixo a
 * conversa que o atendente tinha fixado - que e exatamente o que fixar
 * promete que nao acontece.
 */
function porOrdemDaLista(a, b) {
  if (Boolean(a.pinned_at) !== Boolean(b.pinned_at)) return a.pinned_at ? -1 : 1;
  if (a.pinned_at && b.pinned_at) return new Date(b.pinned_at) - new Date(a.pinned_at);
  return new Date(b.last_message_at) - new Date(a.last_message_at);
}

/**
 * Caixa de entrada + conversa aberta + ligacao em tempo real.
 *
 * A lista e os contadores vem do REST no arranque e passam a ser mantidos
 * pelos eventos do socket - nao ha polling.
 */
export function useInbox({ config, utilizadorId, onUnauthorized, notificar }) {
  const [filtro, setFiltro] = useState('todos');
  const [tickets, setTickets] = useState([]);
  const [contadores, setContadores] = useState({
    pendentes: 0,
    em_andamento: 0,
    meus: 0,
    grupos: 0,
    arquivadas: 0,
    conversas_nao_lidas: 0,
    nao_lidas: 0,
  });
  const [selecionadoId, setSelecionadoId] = useState(null);
  // Copia do ticket aberto. Serve de rede quando ele sai da lista (arquivado,
  // encerrado, ou simplesmente numa aba que ja nao o mostra).
  const [detalhe, setDetalhe] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  // Quem já falou na conversa, pelo histórico inteiro (vem do servidor). É
  // isto que faz a menção aparecer com nome mesmo quando a pessoa falou para
  // trás do pedaço de conversa que está carregado.
  const [participantes, setParticipantes] = useState([]);
  // Mensagem escolhida para responder citando. Guardada aqui porque a caixa
  // de escrita e a lista de bolhas sao componentes irmaos.
  const [aCitar, setACitar] = useState(null);
  // Busca: o termo escrito e o que o servidor devolveu. `resultados` a null
  // quer dizer "sem busca ativa" - a lista normal e que esta na tela.
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [carregandoConversa, setCarregandoConversa] = useState(false);
  // Há histórico mais antigo por carregar? A conversa abre com as últimas
  // MENSAGENS_POR_PAGINA; o resto vem ao rolar para cima.
  const [temAnteriores, setTemAnteriores] = useState(false);
  const [carregandoAnteriores, setCarregandoAnteriores] = useState(false);
  const [ligado, setLigado] = useState(false);
  const [erro, setErro] = useState(null);

  // Lido dentro dos handlers do socket, que sao registados uma vez - sem o ref
  // eles veriam para sempre o primeiro valor de `selecionadoId`.
  const selecionadoRef = useRef(null);
  selecionadoRef.current = selecionadoId;

  const tratarErro = useCallback(
    (err) => {
      if (err instanceof UnauthorizedError) return onUnauthorized();
      setErro(err.message);
    },
    [onUnauthorized],
  );

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [{ tickets: lista }, { counters }] = await Promise.all([
        api.tickets(FILTROS[filtro]),
        api.contadores(),
      ]);
      setTickets(lista);
      setContadores(counters);
    } catch (err) {
      tratarErro(err);
    } finally {
      setCarregando(false);
    }
  }, [filtro, tratarErro]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  // Lidos dentro dos handlers do socket, registados uma so vez.
  const filtroRef = useRef(filtro);
  filtroRef.current = filtro;
  const utilizadorRef = useRef(utilizadorId);
  utilizadorRef.current = utilizadorId;

  /**
   * Aplica a versao nova do ticket na lista: sobe ao topo se continua a
   * pertencer a aba, e SAI da lista se deixou de pertencer (foi arquivado,
   * encerrado, passou a lido...). Sem a segunda metade, arquivar so sumia
   * depois de recarregar a pagina.
   */
  const aplicarTicket = useCallback((ticket) => {
    setTickets((prev) => {
      const resto = prev.filter((t) => t.id !== ticket.id);
      if (!pertenceAoFiltro(ticket, filtroRef.current, utilizadorRef.current)) return resto;
      return [ticket, ...resto].sort(porOrdemDaLista);
    });
    // A conversa aberta continua aberta mesmo depois de sair da lista -
    // arquivar de dentro dela nao deve fechar o que se esta a ler.
    setDetalhe((atual) => (atual?.id === ticket.id ? ticket : atual));
  }, []);

  /** Contadores mudam com arquivar/encerrar/ler - revalida depois da acao. */
  const atualizarContadores = useCallback(async () => {
    try {
      const { counters } = await api.contadores();
      setContadores(counters);
    } catch {
      // Contador desatualizado nao impede trabalhar; o proximo recarregar corrige.
    }
  }, []);

  // --- Socket -------------------------------------------------------------
  useEffect(() => {
    if (!config?.apiBaseUrl || !config?.token) return undefined;

    const socket = ligar(config.apiBaseUrl, config.token);

    socket.on('connect', () => setLigado(true));
    socket.on('disconnect', () => setLigado(false));
    socket.on('connect_error', (err) => {
      setLigado(false);
      // "nao autenticado" vem do middleware do servidor - reconectar nao
      // adianta, o token e que esta velho.
      if (err.message === 'nao autenticado') onUnauthorized();
    });

    socket.on('ticket:updated', aplicarTicket);
    socket.on('message:new', (mensagem) => {
      if (mensagem.ticket_id === selecionadoRef.current) {
        setMensagens((prev) =>
          prev.some((m) => m.id === mensagem.id) ? prev : [...prev, mensagem],
        );
      }
    });

    socket.on('message:reactions', ({ messageId, ticket_id, reactions }) => {
      if (ticket_id !== selecionadoRef.current) return;
      setMensagens((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    });

    socket.on('message:updated', (mensagem) => {
      if (mensagem.ticket_id !== selecionadoRef.current) return;
      setMensagens((prev) => prev.map((m) => (m.id === mensagem.id ? mensagem : m)));
    });

    // Acontece num caso so: o eco do WhatsApp gravou a resposta que saiu pelo
    // Hub como bolha repetida, e o servidor apagou a copia. Ver confirmarEnvio.
    socket.on('message:deleted', ({ id, ticket_id }) => {
      if (ticket_id !== selecionadoRef.current) return;
      setMensagens((prev) => prev.filter((m) => m.id !== id));
    });

    socket.on('inbox:new_message', ({ ticket, message }) => {
      // Sem aviso para a conversa que ja esta aberta na frente do atendente,
      // nem para a que foi silenciada.
      if (ticket.id === selecionadoRef.current || ticket.muted) return;
      notificar?.(ticket, message);
    });

    return () => desligar();
  }, [config?.apiBaseUrl, config?.token, aplicarTicket, notificar, onUnauthorized]);

  // --- Conversa aberta ----------------------------------------------------
  const abrir = useCallback(
    async (ticketId) => {
      setSelecionadoId(ticketId);
      setCarregandoConversa(true);
      setErro(null);
      // A citação pendente pertence à conversa onde foi escolhida. Sem isto
      // ela viajava para a conversa seguinte e a resposta sairia a citar uma
      // mensagem de outro cliente.
      setACitar(null);
      setParticipantes([]);
      try {
        const { ticket: aberto, messages } = await api.mensagens(ticketId);
        setDetalhe(aberto);
        setMensagens(messages);
        // Só em grupo: em conversa 1:1 não há quem mencionar. Falhar aqui não
        // impede ler nem responder - a conversa já está na tela.
        if (aberto.is_group) {
          api
            .participantes(ticketId)
            .then(({ participants }) => {
              if (selecionadoRef.current === ticketId) setParticipantes(participants);
            })
            .catch(() => {});
        }
        // Veio a página cheia: é sinal de que há mais para trás.
        setTemAnteriores(messages.length >= MENSAGENS_POR_PAGINA);
        obter()?.emit('ticket:join', ticketId); // Zera o nao lido no servidor e espelha no WhatsApp do cliente.
        const { ticket: lido } = await api.marcarLido(ticketId);
        aplicarTicket(lido);
        atualizarContadores();
      } catch (err) {
        tratarErro(err);
      } finally {
        setCarregandoConversa(false);
      }
    },
    [aplicarTicket, atualizarContadores, tratarErro],
  );

  /**
   * Busca no SERVIDOR, não na lista carregada.
   *
   * Filtrar no cliente só encontrava o que já estava na aba aberta e dentro
   * do limite da página - uma conversa encerrada, arquivada, ou a 200ª da
   * lista, simplesmente não existia para quem procurava. Aqui a procura
   * ignora as abas de propósito: quem escreve um nome quer achá-lo, esteja
   * onde estiver.
   *
   * Vêm também os contactos guardados SEM conversa na lista - é por eles que
   * se começa um atendimento com quem ainda não escreveu.
   */
  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) {
      setResultados(null);
      setBuscando(false);
      return undefined;
    }

    let cancelado = false;
    setBuscando(true);
    // Espera a pessoa parar de escrever - sem isto era um pedido por tecla.
    const temporizador = setTimeout(async () => {
      try {
        const [{ tickets: achados }, { contacts }] = await Promise.all([
          api.tickets({ q, tipo: 'todos', arquivadas: 'todas', historico: true }),
          api.contactos(q),
        ]);
        if (cancelado) return;
        const jaNaLista = new Set(achados.map((t) => t.contact_id));
        setResultados({
          tickets: achados,
          contatos: contacts.filter((c) => !jaNaLista.has(c.id)),
        });
      } catch (err) {
        if (!cancelado) tratarErro(err);
      } finally {
        if (!cancelado) setBuscando(false);
      }
    }, 250);

    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [busca, tratarErro]);

  /**
   * Abre conversa com quem ainda não escreveu - por contacto guardado ou por
   * número digitado. O servidor é que confirma no WhatsApp se o número
   * existe, antes de criar seja o que for.
   */
  const iniciarConversa = useCallback(
    async (alvo) => {
      try {
        const { ticket } = await api.iniciarConversa(alvo);
        aplicarTicket(ticket);
        setBusca('');
        await abrir(ticket.id);
        return ticket;
      } catch (err) {
        tratarErro(err);
        return null;
      }
    },
    [abrir, aplicarTicket, tratarErro],
  );

  /**
   * Sobe no histórico. A conversa abre pelo fim - que é onde interessa - e
   * as mensagens mais antigas vêm por lotes ao rolar para cima, em vez de
   * carregar meses de conversa de uma vez.
   */
  const carregarAnteriores = useCallback(async () => {
    const ticketId = selecionadoRef.current;
    const maisAntiga = mensagens[0];
    if (!ticketId || !maisAntiga || carregandoAnteriores) return;

    setCarregandoAnteriores(true);
    try {
      const { messages } = await api.mensagens(ticketId, {
        antes: maisAntiga.created_at,
        limite: ANTERIORES_POR_VEZ,
      });
      // Trocou de conversa enquanto isto corria: o lote pertence à anterior.
      if (selecionadoRef.current !== ticketId) return;

      setMensagens((prev) => [...messages, ...prev]);
      setTemAnteriores(messages.length >= ANTERIORES_POR_VEZ);
    } catch (err) {
      tratarErro(err);
    } finally {
      setCarregandoAnteriores(false);
    }
  }, [mensagens, carregandoAnteriores, tratarErro]);

  const fecharConversa = useCallback(async () => {
    const atual = selecionadoRef.current;
    if (atual) obter()?.emit('ticket:leave', atual);
    setSelecionadoId(null);
    setDetalhe(null);
    setMensagens([]);
    setParticipantes([]);
    setACitar(null);
  }, []);

  const enviar = useCallback(
    async (payload) => {
      const ticketId = selecionadoRef.current;
      if (!ticketId) return;
      try {
        await api.enviar(ticketId, { ...payload, replyTo: aCitar?.waha_message_id ?? null });
        setACitar(null);
      } catch (err) {
        tratarErro(err);
        throw err;
      }
    },
    [aCitar, tratarErro],
  );

  /**
   * Assume (ou transfere) a conversa.
   *
   * O 409 não é uma falha: quer dizer que a conversa ganhou dono entre o
   * clique e o pedido. O servidor devolve o ticket atualizado, então aplica-se
   * logo - e aí o botão já passa a perguntar "assumir mesmo assim?" antes de
   * tentar outra vez, em vez de deixar a pessoa a bater contra o mesmo erro.
   */
  const assumir = useCallback(
    async (ticketId, body) => {
      try {
        const { ticket } = await api.assumir(ticketId, body);
        aplicarTicket(ticket);
        return ticket;
      } catch (err) {
        if (err.status === 409 && err.dados?.ticket) {
          aplicarTicket(err.dados.ticket);
          setErro(`${err.message}. Clique em Assumir de novo para ficar com ela.`);
          return null;
        }
        tratarErro(err);
        return null;
      }
    },
    [aplicarTicket, tratarErro],
  );

  const fecharTicket = useCallback(
    async (ticketId) => {
      try {
        const { ticket } = await api.fechar(ticketId);
        aplicarTicket(ticket);
        if (selecionadoRef.current === ticketId) await fecharConversa();
      } catch (err) {
        tratarErro(err);
      }
    },
    [aplicarTicket, fecharConversa, tratarErro],
  );

  /**
   * Acoes que mudam so o estado do ticket (arquivar, silenciar, reabrir,
   * encerrar). Todas seguem o mesmo roteiro, por isso partilham o invólucro.
   */
  const acaoNoTicket = useCallback(
    async (fn, ticketId) => {
      try {
        const { ticket } = await fn(ticketId);
        aplicarTicket(ticket);
        atualizarContadores();
        return ticket;
      } catch (err) {
        tratarErro(err);
        return null;
      }
    },
    [aplicarTicket, atualizarContadores, tratarErro],
  );

  const arquivar = useCallback(
    (ticketId, valor) => acaoNoTicket((id) => api.arquivar(id, valor), ticketId),
    [acaoNoTicket],
  );

  const silenciar = useCallback(
    (ticketId, valor) => acaoNoTicket((id) => api.silenciar(id, valor), ticketId),
    [acaoNoTicket],
  );

  const reabrir = useCallback((ticketId) => acaoNoTicket(api.reabrir, ticketId), [acaoNoTicket]);

  const fixar = useCallback(
    (ticketId, valor) => acaoNoTicket((id) => api.fixar(id, valor), ticketId),
    [acaoNoTicket],
  );

  const marcarNaoLido = useCallback(
    (ticketId) => acaoNoTicket(api.marcarNaoLido, ticketId),
    [acaoNoTicket],
  );

  /**
   * Reage a uma mensagem. Clicar no emoji que já se usou retira a reação -
   * é o mesmo gesto do WhatsApp.
   */
  const reagir = useCallback(
    async (messageId, emoji) => {
      const ticketId = selecionadoRef.current;
      if (!ticketId) return;
      try {
        const { reactions } = await api.reagir(ticketId, messageId, emoji);
        setMensagens((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
      } catch (err) {
        tratarErro(err);
      }
    },
    [tratarErro],
  );

  /** Nota interna - entra na conversa como mensagem, sem ir pro WhatsApp. */
  const adicionarNota = useCallback(
    async (texto) => {
      const ticketId = selecionadoRef.current;
      if (!ticketId) return;
      try {
        const { message } = await api.nota(ticketId, texto);
        setMensagens((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      } catch (err) {
        tratarErro(err);
        throw err;
      }
    },
    [tratarErro],
  );

  /** Grava a ficha do contacto e reflete o novo nome na lista na hora. */
  const salvarContacto = useCallback(
    async (dados) => {
      const ticket = tickets.find((t) => t.id === selecionadoRef.current);
      if (!ticket) return;
      try {
        const { contact } = await api.atualizarContacto(ticket.contact_id, dados);
        aplicarTicket({
          ...ticket,
          contact_name: contact.name,
          contact_tags: contact.tags,
        });
      } catch (err) {
        tratarErro(err);
      }
    },
    [tickets, aplicarTicket, tratarErro],
  );

  const selecionado =
    tickets.find((t) => t.id === selecionadoId) ?? (detalhe?.id === selecionadoId ? detalhe : null);

  return {
    filtro,
    setFiltro,
    tickets,
    contadores,
    selecionado,
    selecionadoId,
    mensagens,
    participantes,
    carregando,
    carregandoConversa,
    temAnteriores,
    carregandoAnteriores,
    carregarAnteriores,
    ligado,
    erro,
    setErro,
    recarregar,
    busca,
    setBusca,
    resultados,
    buscando,
    iniciarConversa,
    abrir,
    fecharConversa,
    enviar,
    assumir,
    fecharTicket,
    salvarContacto,
    arquivar,
    fixar,
    marcarNaoLido,
    aCitar,
    setACitar,
    silenciar,
    reabrir,
    adicionarNota,
    reagir,
  };
}
