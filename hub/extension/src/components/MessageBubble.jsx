import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  Copy,
  CornerUpLeft,
  FileText,
  ImageOff,
  Lock,
  Smartphone,
} from 'lucide-react';
import { copiarImagem, podeCopiarImagem } from '../lib/clipboard';
import { urlDeMedia } from '../api/client';
import { cn } from '../lib/cn';
import { hora } from '../lib/format';
import AudioPlayer from './AudioPlayer';
import Avatar from './Avatar';
import EmojiPicker from './EmojiPicker';
import Reactions, { BarraReacoes } from './Reactions';

/** Relogio -> visto duplo azul: o mesmo vocabulario do WhatsApp. */
function Recibo({ status }) {
  if (status === 'PENDING') return <Clock size={13} className="opacity-60" />;
  if (status === 'FAILED') return <AlertCircle size={13} className="text-danger" />;
  if (status === 'READ') return <CheckCheck size={13} className="text-read-receipt" />;
  if (status === 'DELIVERED') return <CheckCheck size={13} className="opacity-60" />;
  return <Check size={13} className="opacity-60" />;
}

/**
 * O que, dentro do texto, deixa de ser texto: menções e endereços.
 *
 * Tudo num padrão só porque o `split` com grupo de captura devolve as partes
 * alternadas - texto, achado, texto, achado - e é por essa alternância que se
 * sabe o que é o quê, sem voltar a testar o texto normal.
 *
 * A ordem das alternativas importa: menção antes de e-mail (as duas têm "@"),
 * e e-mail antes do domínio solto (senão "ana@cajupar.com.br" virava um link
 * para "cajupar.com.br"). Domínio solto só com as terminações da lista -
 * ninguém escreve "www" para partilhar um link, mas toda a gente escreve
 * "arquivo.pdf", e isso não é endereço nenhum.
 */
const ACHADOS = new RegExp(
  `(${[
    '@\\d{5,20}',
    '(?:https?://|www\\.)[^\\s<>"]+',
    '[\\w.+-]+@[\\w-]+\\.[\\w.-]*[\\w]',
    '(?:[a-z0-9][a-z0-9-]*\\.)+(?:com\\.br|org\\.br|gov\\.br|net\\.br|com|net|org|io|app|dev|me|co|info|br)(?:/[^\\s<>"]*)?',
  ].join('|')})`,
  'gi',
);

const SO_MENCAO = /^@\d{5,20}$/;
// Pontuação final não faz parte do endereço: "veja cajupar.com.br." não leva
// o ponto dentro do link, senão a página abre com um caractere a mais.
const PONTUACAO_FINAL = /[.,;:!?)\]}>"']+$/;

/** Endereço do que foi escrito -> o que o navegador precisa de receber. */
function destinoDe(alvo) {
  if (/^https?:\/\//i.test(alvo)) return alvo;
  if (alvo.includes('@')) return `mailto:${alvo}`;
  return `https://${alvo}`;
}

/**
 * Texto da mensagem com links clicáveis e menções pelo nome.
 *
 * O WhatsApp envia a menção como o IDENTIFICADOR da pessoa, não como o nome -
 * é isso que chega no webhook e é isso que fica gravado. Quando sabemos o nome
 * mostramos "@Fulano", como no WhatsApp; quando não, fica o número, que é tudo
 * o que temos. A busca tenta o número inteiro e, depois, os últimos dígitos:
 * a mesma pessoa chega ora pelo telefone, ora pelo identificador interno.
 */
function TextoRico({ texto, nomes }) {
  return String(texto)
    .split(ACHADOS)
    .map((parte, i) => {
      // Índice par = texto comum; ímpar = um achado do padrão acima.
      if (!parte || i % 2 === 0) return parte;

      if (SO_MENCAO.test(parte)) {
        const numero = parte.slice(1);
        const nome = nomes?.get(numero) ?? (numero.length >= 8 && nomes?.get(numero.slice(-8)));
        return (
          <span key={i} className="font-semibold text-accent">
            @{nome || numero}
          </span>
        );
      }

      const cauda = PONTUACAO_FINAL.exec(parte)?.[0] ?? '';
      const alvo = cauda ? parte.slice(0, -cauda.length) : parte;
      return (
        <span key={i}>
          <a
            href={destinoDe(alvo)}
            target="_blank"
            rel="noreferrer noopener"
            // O clique é para abrir o link, não para mexer na conversa por
            // baixo (selecionar, citar com duplo clique).
            onClick={(e) => e.stopPropagation()}
            className="break-all font-medium underline underline-offset-2 hover:opacity-80"
          >
            {alvo}
          </a>
          {cauda}
        </span>
      );
    });
}

/** O que dizer de um anexo que não temos: ao menos de que tipo ele era. */
function nomeDoTipo(mimetype) {
  if (mimetype?.startsWith('image/')) return 'Foto';
  if (mimetype?.startsWith('audio/')) return 'Áudio';
  if (mimetype?.startsWith('video/')) return 'Vídeo';
  return 'Anexo';
}

/**
 * Copiar a foto sem ter de a abrir primeiro - e o gesto que se espera depois
 * de usar o WhatsApp. No rato aparece ao passar por cima; no telemovel nao ha
 * "passar por cima", entao fica sempre visivel, discreto no canto.
 */
function BotaoCopiarImagem({ src }) {
  const [estado, setEstado] = useState('pronto');

  if (!podeCopiarImagem()) return null;

  async function copiar(e) {
    // Sem isto o clique chegava a imagem por baixo e abria o visualizador.
    e.stopPropagation();
    setEstado('copiando');
    try {
      await copiarImagem(src);
      setEstado('copiado');
    } catch {
      setEstado('erro');
    }
    setTimeout(() => setEstado('pronto'), 1800);
  }

  return (
    <button
      onClick={copiar}
      disabled={estado === 'copiando'}
      title={estado === 'erro' ? 'Não consegui copiar' : 'Copiar imagem'}
      aria-label="Copiar imagem"
      className={cn(
        'absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur transition',
        'lg:opacity-0 lg:group-hover:opacity-100',
        estado === 'erro' && 'bg-danger/80',
      )}
    >
      {estado === 'copiado' ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}

function Media({ url, mimetype, onAbrirImagem, daNossaBolha }) {
  const [falhou, setFalhou] = useState(false);

  // O endereco gravado e relativo; quem o torna absoluto e o cliente, porque
  // a API pode estar em localhost, no tunel ou num dominio.
  const src = urlDeMedia(url);

  // Sem tipo nenhum não houve anexo - a mensagem era só texto.
  if (!src && !mimetype) return null;

  // Anexo que não carrega, ou que o WhatsApp anunciou e nunca nos entregou:
  // dizer o que aconteceu, em vez de um quadrado vazio que não explica nada.
  if (!src || falhou) {
    return (
      <span className="mb-1 flex items-center gap-1.5 rounded-md bg-black/10 px-2 py-1.5 text-xs opacity-80">
        <ImageOff size={13} />
        {nomeDoTipo(mimetype)} indisponível
      </span>
    );
  }

  if (mimetype?.startsWith('image/')) {
    return (
      <div className="group relative mb-1 w-fit">
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFalhou(true)}
          onClick={() => onAbrirImagem(src)}
          className="max-h-60 cursor-zoom-in rounded-md object-cover lg:max-h-80"
        />
        <BotaoCopiarImagem src={src} />
      </div>
    );
  }

  if (mimetype?.startsWith('audio/')) {
    return <AudioPlayer src={src} onErro={() => setFalhou(true)} claro={daNossaBolha} />;
  }

  if (mimetype?.startsWith('video/')) {
    return (
      <video
        controls
        preload="metadata"
        src={src}
        onError={() => setFalhou(true)}
        className="mb-1 max-h-72 rounded-md"
      />
    );
  }

  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      className="mb-1 flex items-center gap-2 rounded-md bg-black/10 px-2 py-1.5 text-xs underline"
    >
      <FileText size={13} />
      Abrir arquivo
    </a>
  );
}

export default function MessageBubble({
  mensagem,
  onAbrirImagem,
  onCitar,
  emGrupo = false,
  // `seguida` = a mesma pessoa falou logo antes. Nesse caso não repetimos
  // avatar nem nome, como no WhatsApp - senão a conversa vira uma coluna de
  // nomes repetidos.
  seguida = false,
  onReagir,
  // Identificador -> nome de quem já falou nesta conversa, para as menções
  // aparecerem com nome em vez do número cru.
  nomes,
  // Esta é a mensagem que está a ser respondida agora.
  citando = false,
}) {
  const [maisEmojis, setMaisEmojis] = useState(false);
  // Quais emojis já são meus nesta mensagem - a barra marca-os.
  const minhas = useMemo(
    () => new Set((mensagem.reactions ?? []).filter((r) => r.minha).map((r) => r.emoji)),
    [mensagem.reactions],
  );
  const podeReagir = Boolean(onReagir && mensagem.waha_message_id && !mensagem.is_internal);
  const reagir = (emoji) => {
    setMaisEmojis(false);
    onReagir?.(mensagem.id, emoji);
  };

  const doCliente = mensagem.sender_type === 'CLIENT';
  const falhou = mensagem.message_status === 'FAILED';
  const nota = mensagem.is_internal === true;

  // Nota interna nao e uma mensagem da conversa - e um recado da equipe que o
  // cliente nunca recebe. Por isso fica centrada e com outra cor, para nunca
  // se confundir com o que foi mesmo enviado.
  if (nota) {
    return (
      <div className="mt-2 flex animate-bubble-in justify-center">
        <div className="max-w-[90%] rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm leading-snug text-text lg:max-w-[70%]">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-80">
            <Lock size={11} />
            Nota interna · {mensagem.sender_user_name ?? 'equipe'}
          </p>
          <p className="whitespace-pre-wrap break-words">
            <TextoRico texto={mensagem.content} nomes={nomes} />
          </p>
          <p className="mt-1 text-right text-xs tabular-nums opacity-70">
            {hora(mensagem.created_at)}
          </p>
        </div>
      </div>
    );
  }

  const ferramentas = podeReagir && (
    <div className="relative shrink-0 self-center opacity-0 transition group-hover:opacity-100">
      <BarraReacoes
        onReagir={(e) => reagir(minhas.has(e) ? '' : e)}
        onAbrirMais={() => setMaisEmojis(true)}
        minhas={minhas}
      />
      {maisEmojis && (
        <div className="absolute bottom-[calc(100%+6px)] right-0">
          <EmojiPicker onEscolher={reagir} onFechar={() => setMaisEmojis(false)} />
        </div>
      )}
    </div>
  );

  // Citar exige que a mensagem exista no WhatsApp - nota interna não tem id lá.
  const podeCitar = Boolean(onCitar && mensagem.waha_message_id);

  /**
   * Duplo clique responde citando, como no WhatsApp.
   *
   * Vale a LINHA inteira, não só o balão: acertar dois cliques rápidos dentro
   * de um balão curto é mais difícil do que parece, e no WhatsApp o gesto
   * também pega na linha toda.
   *
   * Botões e anexos ficam de fora - dois cliques num botão de reagir são dois
   * cliques nesse botão, não um pedido para responder.
   *
   * A seleção que o duplo clique provoca é desfeita: sem isto fica uma
   * palavra marcada a azul no meio da conversa, como se o clique tivesse
   * falhado em vez de ter funcionado.
   */
  function citarComDuploClique(evento) {
    if (!podeCitar) return;
    if (evento.target.closest('button, a, img, video, audio')) return;

    evento.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    onCitar(mensagem);
  }

  const botaoCitar = podeCitar && (
    <button
      onClick={() => onCitar(mensagem)}
      title="Responder citando"
      className="shrink-0 self-center rounded-md p-1 text-muted opacity-0 hover:bg-surface-2 hover:text-accent group-hover:opacity-100"
    >
      <CornerUpLeft size={14} />
    </button>
  );

  return (
    <div
      onDoubleClick={citarComDuploClique}
      title={podeCitar ? 'Clique duas vezes para responder a esta mensagem' : undefined}
      className={cn(
        'group flex animate-bubble-in items-end gap-2',
        doCliente ? 'justify-start' : 'justify-end',
        // Mensagens da mesma pessoa ficam coladas; muda de pessoa, respira.
        seguida ? 'mt-0.5' : 'mt-2.5',
      )}
    >
      {/* Em grupo, cada mensagem tem a cara de quem falou - é o que permite
          seguir a conversa sem reler o nome a cada linha. */}
      {doCliente && emGrupo && (
        <span className="w-[30px] shrink-0">
          {!seguida && (
            <Avatar
              nome={mensagem.author_name}
              chave={mensagem.author_id}
              foto={mensagem.author_avatar}
              size={30}
            />
          )}
        </span>
      )}

      {!doCliente && botaoCitar}
      {!doCliente && ferramentas}

      <div
        className={cn(
          'flex max-w-[92%] flex-col lg:max-w-[62%]',
          doCliente ? 'items-start' : 'items-end',
        )}
      >
        <div
          className={cn(
            'w-full rounded-lg px-2.5 py-1.5 text-sm leading-relaxed shadow-card lg:px-3 lg:py-2',
            // A nossa bolha e um tom suave da marca, nao o accent cheio: fundo
            // saturado atras de texto corrido cansa e derruba o contraste.
            doCliente ? 'bg-bubble-in text-text' : 'bg-bubble-out text-bubble-out-text',
            // O canto "rabinho" so na primeira de uma sequencia.
            !seguida && (doCliente ? 'rounded-tl-sm' : 'rounded-tr-sm'),
            falhou && 'ring-1 ring-danger',
            // Marca a mensagem que está a ser respondida: sem isto o duplo
            // clique não dá sinal nenhum aqui em cima, e parece que falhou.
            citando && 'ring-2 ring-accent',
          )}
        >
          {doCliente && emGrupo && !seguida && mensagem.author_name && (
            <p className="mb-0.5 text-xs font-semibold text-accent">{mensagem.author_name}</p>
          )}

          {/* Resposta dada fora do Hub (telemóvel, WhatsApp Web). Sem este
              aviso ela passa por resposta da equipa e ninguém sabe que o
              atendimento continuou por outro canal. */}
          {!doCliente && mensagem.from_phone && !seguida && (
            <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold opacity-70">
              <Smartphone size={11} />
              Enviada pelo celular
            </p>
          )}

          {/* Trecho citado, como no WhatsApp: barra lateral + prévia curta. */}
          {mensagem.reply_to_content != null && (
            <div className="mb-1 rounded-sm border-l-[3px] border-accent bg-black/[.08] px-2 py-1 text-xs">
              <p className="font-semibold text-accent">
                {mensagem.reply_to_sender_type === 'AGENT'
                  ? (mensagem.reply_to_author ?? 'Atendimento')
                  : (mensagem.reply_to_author ?? 'Cliente')}
              </p>
              <p className="line-clamp-2 opacity-80">{mensagem.reply_to_content || 'Anexo'}</p>
            </div>
          )}

          <Media
            url={mensagem.media_url}
            mimetype={mensagem.media_mimetype}
            onAbrirImagem={onAbrirImagem}
            daNossaBolha={!doCliente}
          />

          {/* Hora e recibo flutuam no fim do texto, como no WhatsApp: o `float`
            deixa a última linhrodando à volta deles, em vez de a hora ocupar
            uma linha inteira só para si. */}
          <span className="float-right ml-2 mt-1 flex translate-y-0.5 items-center gap-1 text-xs tabular-nums opacity-60">
            {hora(mensagem.created_at)}
            {!doCliente && <Recibo status={mensagem.message_status} />}
          </span>

          {mensagem.content && (
            <span className="whitespace-pre-wrap break-words">
              <TextoRico texto={mensagem.content} nomes={nomes} />
            </span>
          )}

          <span className="clear-both block" />

          {falhou && (
            <p className="mt-1 text-xs font-semibold text-danger">
              Não foi entregue — tente enviar de novo.
            </p>
          )}
        </div>

        <Reactions reactions={mensagem.reactions} onReagir={(e) => reagir(e)} />
      </div>

      {doCliente && ferramentas}
      {doCliente && botaoCitar}
    </div>
  );
}
