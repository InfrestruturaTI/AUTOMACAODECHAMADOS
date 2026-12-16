import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Clock, Loader2, Smartphone } from 'lucide-react';
import ChatHeader from './ChatHeader';
import Composer from './Composer';
import ContactEditor from './ContactEditor';
import MediaViewer from './MediaViewer';
import MessageBubble from './MessageBubble';
/** Há quanto tempo a conversa espera - o design mostra "há 7 min". */
function esperaNaFila(ticket) {
  const min = Math.max(1, Math.round((Date.now() - new Date(ticket.last_message_at)) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`;
}

const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
function rotuloDoDia(iso) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);

  const mesmoDia = (a, b) =>
    a.getDate() === b.getDate() &&
    a.getMonth() === b.getMonth() &&
    a.getFullYear() === b.getFullYear();

  if (mesmoDia(d, hoje)) return 'Hoje';
  if (mesmoDia(d, ontem)) return 'Ontem';
  return DIA.format(d);
}

const JANELA_AGRUPAMENTO_MS = 5 * 60 * 1000;

/**
 * Quem já falou nesta conversa, pelo identificador do WhatsApp.
 *
 * Serve a duas coisas: escrever "@" e escolher alguém, e mostrar as menções
 * recebidas com nome em vez do número. A lista sai das mensagens carregadas
 * porque é onde os nomes existem - o WhatsApp manda o nome de quem fala em
 * cada mensagem, e não há de onde tirar o nome de quem nunca falou.
 */
function quemFalou(mensagens, conhecidos) {
  const porId = new Map();
  // Primeiro o que veio do servidor (histórico inteiro), depois o que está na
  // tela - assim quem acabou de falar entra na lista sem esperar recarga, e
  // quem falou há mil mensagens continua lá.
  for (const p of conhecidos) porId.set(p.id, p);
  for (const m of mensagens) {
    if (!m.author_id || !m.author_name) continue;
    // O identificador vem como "123@lid"; nas menções aparece só o número.
    porId.set(m.author_id, { id: m.author_id, nome: m.author_name, avatar: m.author_avatar });
  }
  return [...porId.values()];
}

/**
 * Número -> nome, para a menção recebida aparecer com nome e não com o número.
 *
 * Além do número completo grava-se uma chave curta (os últimos 8 dígitos): o
 * WhatsApp ora manda a menção com o telefone, ora com o identificador interno
 * da conta (LID), e nesses casos os dois só coincidem no fim. A chave curta só
 * entra quando aponta para UMA pessoa - se duas pessoas da conversa acabarem
 * nos mesmos 8 dígitos não há como escolher, e fica o número, como antes.
 */
function mapaDeNomes(participantes) {
  const porNumero = new Map();
  const curtos = new Map();

  for (const p of participantes) {
    const numero = String(p.id).replace(/\D/g, '');
    if (!numero || !p.nome) continue;
    porNumero.set(numero, p.nome);

    const curto = numero.slice(-8);
    if (curto.length < 8) continue;
    const jaVisto = curtos.get(curto);
    curtos.set(curto, jaVisto === undefined || jaVisto === p.nome ? p.nome : null);
  }

  for (const [curto, nome] of curtos) {
    if (nome && !porNumero.has(curto)) porNumero.set(curto, nome);
  }
  return porNumero;
}

/**
 * Diz se a mensagem continua a anterior: mesma pessoa, mesmo lado, pouco
 * tempo depois. Serve para não repetir avatar e nome em cada linha.
 */
function ehContinuacao(atual, anterior) {
  if (!anterior) return false;
  if (atual.is_internal || anterior.is_internal) return false;
  if (atual.sender_type !== anterior.sender_type) return false;
  // Respondido pelo celular e respondido pelo Hub são origens diferentes: se
  // ficassem coladas, o aviso "pelo celular" sumia na primeira da sequência.
  if (Boolean(atual.from_phone) !== Boolean(anterior.from_phone)) return false;
  if ((atual.author_name ?? null) !== (anterior.author_name ?? null)) return false;
  return new Date(atual.created_at) - new Date(anterior.created_at) < JANELA_AGRUPAMENTO_MS;
}

/** Agrupa por dia para desenhar os separadores, como no WhatsApp. */
function porDia(mensagens) {
  const grupos = [];
  for (const m of mensagens) {
    const rotulo = rotuloDoDia(m.created_at);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.rotulo === rotulo) ultimo.mensagens.push(m);
    else grupos.push({ rotulo, mensagens: [m] });
  }
  return grupos;
}

export default function ChatView({
  ticket,
  mensagens,
  // Quem já falou na conversa, pelo histórico inteiro - vem do servidor.
  participantesConhecidos = [],
  carregando,
  utilizadorId,
  onVoltar,
  onEnviar,
  onNota,
  onAssumir,
  onFechar,
  onSalvarContacto,
  onArquivar,
  onSilenciar,
  onReabrir,
  aCitar,
  onCitar,
  papel = 'glow',
  onReagir,
  temAnteriores = false,
  carregandoAnteriores = false,
  onCarregarAnteriores,
}) {
  const tela = useRef(null);
  // Altura do conteúdo antes de receber um lote antigo, para repor a posição.
  const alturaAntes = useRef(0);
  const [editando, setEditando] = useState(false);
  const [imagemAberta, setImagemAberta] = useState(null);

  /**
   * Abrir uma conversa cai no FIM dela, como no WhatsApp.
   *
   * Isto já esteve preso a `mensagens.length`, e falhava justamente nas
   * conversas mais usadas: como a conversa vem cortada nas últimas 200, sair
   * de uma conversa cheia para outra conversa cheia não mudava o número, o
   * efeito não corria, e ficava-se onde a anterior tinha ficado.
   *
   * As fotos carregam depois do primeiro desenho e empurram tudo para baixo -
   * por isso reajusta-se enquanto o conteúdo ainda muda de tamanho, senão
   * "ir ao fim" aterra a meio.
   */
  useLayoutEffect(() => {
    const el = tela.current;
    if (!el || carregando) return undefined;

    const irAoFim = () => {
      el.scrollTop = el.scrollHeight;
    };
    irAoFim();

    const observador = new ResizeObserver(irAoFim);
    for (const alvo of [el, ...el.querySelectorAll('img, video')]) observador.observe(alvo);

    // Passado isto a conversa é de quem está a ler: uma imagem que acabou de
    // chegar não pode desfazer uma rolagem feita à mão.
    const parar = setTimeout(() => observador.disconnect(), 1500);
    return () => {
      clearTimeout(parar);
      observador.disconnect();
    };
  }, [ticket?.id, carregando]);

  /**
   * Repõe a posição depois de carregar histórico antigo: sem isto a conversa
   * dava um salto para trás a cada lote, e lia-se a mesma coisa duas vezes.
   */
  useLayoutEffect(() => {
    const el = tela.current;
    if (!el || !alturaAntes.current) return;
    el.scrollTop += el.scrollHeight - alturaAntes.current;
    alturaAntes.current = 0;
  }, [mensagens]);

  /**
   * Mensagem nova só puxa para baixo se já se estava no fim. Quem subiu para
   * reler alguma coisa não deve ser atirado para o fundo a meio da leitura.
   */
  useEffect(() => {
    const el = tela.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [mensagens]);

  /** Chegar ao topo traz o lote anterior. */
  function aoRolar(e) {
    const el = e.currentTarget;
    if (el.scrollTop > 120) return;
    if (!temAnteriores || carregandoAnteriores) return;
    alturaAntes.current = el.scrollHeight;
    onCarregarAnteriores();
  }

  const dias = useMemo(() => porDia(mensagens), [mensagens]);

  const participantes = useMemo(
    () => quemFalou(mensagens, participantesConhecidos),
    [mensagens, participantesConhecidos],
  );
  // Só a parte numérica: é assim que a menção chega dentro do texto.
  const nomesPorNumero = useMemo(() => mapaDeNomes(participantes), [participantes]);

  /**
   * Esc volta, como no WhatsApp Web. A ordem importa: fecha primeiro o que
   * estiver por cima, e só sai da conversa quando não há mais nada aberto -
   * senão cancelar um menu levava a pessoa para fora da conversa toda.
   *
   * Quem tem camada própria (visualizador de imagem, seletor de emoji, menus)
   * trata do seu Esc sozinho e marca-se com `data-camada`; aqui damos a vez.
   */
  useEffect(() => {
    const aoTeclar = (e) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[data-camada]')) return;

      if (editando) return setEditando(false);
      if (aCitar) return onCitar(null);
      onVoltar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [editando, aCitar, onCitar, onVoltar]);

  if (!ticket) return null;

  const meu = ticket.assigned_user_id === utilizadorId;
  const fechado = ticket.status === 'CLOSED';

  return (
    <div className="flex h-full flex-col">
      <ChatHeader
        ticket={ticket}
        meu={meu}
        onVoltar={onVoltar}
        onAssumir={onAssumir}
        onTransferir={onAssumir}
        onEditar={() => setEditando((v) => !v)}
        onArquivar={(valor) => onArquivar(ticket.id, valor)}
        onSilenciar={(valor) => onSilenciar(ticket.id, valor)}
        onFechar={onFechar}
        onReabrir={() => onReabrir(ticket.id)}
      />

      {/* Banner de fila do design: só enquanto ninguém assumiu. Quando já
          houve resposta por fora, a conversa não está parada na fila - mas
          continua sem dono, e é isso que o aviso passa a dizer. */}
      {!fechado && !ticket.assigned_user_id && (
        <div className="flex animate-slide-up items-center gap-2 border-b border-warning/[.12] bg-warning/[.07] px-3 py-2 text-xs text-warning lg:gap-2.5 lg:px-6 lg:py-2.5 lg:text-sm">
          {ticket.answered_externally_at ? (
            <Smartphone size={16} className="shrink-0" />
          ) : (
            <Clock size={16} className="shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            {ticket.answered_externally_at ? (
              <>
                Respondida fora do sistema, <b className="text-accent-soft">sem ninguém assumir</b>.
                Assuma para continuar o atendimento por aqui.
              </>
            ) : (
              <>
                Na fila há <b className="text-accent-soft">{esperaNaFila(ticket)}</b> sem atendente.
                Assuma para responder em nome do Cajupar.
              </>
            )}
          </span>
          <button
            onClick={() => onAssumir(ticket.id)}
            className="shrink-0 font-bold text-accent-soft hover:underline"
          >
            Assumir agora →
          </button>
        </div>
      )}

      {editando && (
        <ContactEditor
          ticket={ticket}
          onSalvar={onSalvarContacto}
          onFechar={() => setEditando(false)}
        />
      )}

      <div
        ref={tela}
        onScroll={aoRolar}
        data-papel={papel}
        className="tela-conversa relative min-h-0 flex-1 overflow-y-auto px-2 py-3 lg:px-[8%] lg:py-6"
      >
        {/* Aviso de que ainda há conversa acima - e botão para quem prefere
            clicar a rolar até ao topo. */}
        {!carregando && temAnteriores && (
          <div className="flex justify-center pb-2">
            <button
              onClick={onCarregarAnteriores}
              disabled={carregandoAnteriores}
              className="flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted hover:text-accent disabled:opacity-60"
            >
              {carregandoAnteriores && <Loader2 size={12} className="animate-spin" />}
              {carregandoAnteriores ? 'Carregando...' : 'Ver mensagens anteriores'}
            </button>
          </div>
        )}

        {carregando ? (
          <div className="flex h-full items-center justify-center text-muted">
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : mensagens.length === 0 ? (
          <p className="pt-10 text-center text-xs text-muted">
            Nenhuma mensagem nesta conversa ainda.
          </p>
        ) : (
          dias.map((dia) => (
            <div key={dia.rotulo}>
              <div className="sticky top-0 z-[1] flex justify-center py-1">
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-muted backdrop-blur">
                  {dia.rotulo}
                </span>
              </div>
              {dia.mensagens.map((m, i) => (
                <MessageBubble
                  key={m.id}
                  mensagem={m}
                  emGrupo={Boolean(ticket.is_group)}
                  seguida={ehContinuacao(m, dia.mensagens[i - 1])}
                  onAbrirImagem={setImagemAberta}
                  onCitar={onCitar}
                  onReagir={onReagir}
                  nomes={nomesPorNumero}
                  citando={aCitar?.id === m.id}
                />
              ))}
            </div>
          ))
        )}
      </div>

      <Composer
        onEnviar={onEnviar}
        onNota={onNota}
        desativado={fechado}
        aCitar={aCitar}
        onCancelarCitacao={() => onCitar(null)}
        // Mencionar só faz sentido em grupo: em conversa 1:1 não há quem
        // escolher, e o WhatsApp também não oferece.
        participantes={ticket.is_group ? participantes : []}
      />

      <MediaViewer url={imagemAberta} onFechar={() => setImagemAberta(null)} />
    </div>
  );
}
