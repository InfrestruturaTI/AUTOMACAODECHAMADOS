import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerUpLeft, Loader2, Lock, Paperclip, Send, Smile, X } from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';
import Avatar from './Avatar';
import EmojiPicker from './EmojiPicker';

/**
 * Rótulo local de uma menção: "@PrimeiroNome", sem espaços.
 *
 * O WhatsApp não aceita o nome - a menção viaja como o identificador da
 * pessoa. Mas escrever "@31474124345362" na caixa é ilegível, então
 * mostra-se o nome enquanto se escreve e troca-se pelo identificador só na
 * hora de enviar (ver `resolverMencoes`).
 */
function rotuloDe(nome, id, usados) {
  // Só letras e números: espaços e emoji no meio do rótulo quebrariam a
  // troca na hora de enviar. Nome que não sobrevive a isso (há quem se chame
  // só com emoji) cai no número, que é feio mas funciona.
  const limpo = String(nome).trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}_]/gu, '');
  const base = `@${limpo || id.replace(/@.*$/, '')}`;
  if (!usados.has(base)) return base;
  // Dois "Lucas" na mesma conversa: o segundo precisa de rótulo próprio, ou
  // a troca na hora de enviar marcaria sempre a mesma pessoa.
  for (let i = 2; ; i += 1) {
    const tentativa = `${base}${i}`;
    if (!usados.has(tentativa)) return tentativa;
  }
}

/**
 * Troca os rótulos pelo que o WhatsApp entende e devolve a lista de
 * endereços a marcar.
 *
 * Só conta a menção cujo rótulo ainda está no texto: quem apagou o "@Lucas"
 * depois de o inserir não quer marcar o Lucas. Os rótulos mais longos vão
 * primeiro porque "@Lucas" é prefixo de "@Lucas2".
 */
function resolverMencoes(texto, mencoes) {
  let saida = texto;
  const enderecos = [];

  for (const m of [...mencoes].sort((a, b) => b.rotulo.length - a.rotulo.length)) {
    if (!saida.includes(m.rotulo)) continue;
    saida = saida.split(m.rotulo).join(`@${m.id.replace(/@.*$/, '')}`);
    enderecos.push(m.id);
  }

  return { texto: saida, mentions: enderecos };
}

/**
 * Caixa de escrita. O anexo sobe primeiro (POST /api/media) e so depois a
 * mensagem e enviada com o caminho devolvido - e o WAHA que vai buscar o
 * arquivo a esse endereco.
 *
 * O modo NOTA usa outra rota (/notes) e nunca passa pelo WhatsApp. A caixa
 * muda de cor inteira nesse modo, de propósito: mandar para o cliente o que
 * era recado interno e o erro mais caro que se pode cometer aqui.
 */
export default function Composer({
  onEnviar,
  onNota,
  desativado,
  aCitar,
  onCancelarCitacao,
  participantes = [],
}) {
  const [texto, setTexto] = useState('');
  const [anexo, setAnexo] = useState(null);
  const [modoNota, setModoNota] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const inputArquivo = useRef(null);
  const caixaTexto = useRef(null);
  const [emojis, setEmojis] = useState(false);
  // Menções já inseridas neste rascunho: rótulo visível -> endereço real.
  const [mencoes, setMencoes] = useState([]);
  // Termo sendo escrito depois do "@", ou null quando não se está a mencionar.
  const [termoMencao, setTermoMencao] = useState(null);
  const [escolhida, setEscolhida] = useState(0);

  /**
   * Quem cabe no que está a ser escrito. Nota interna não vai ao WhatsApp,
   * então marcar alguém ali não significaria nada - por isso fica de fora.
   */
  const sugestoes = useMemo(() => {
    if (termoMencao === null || modoNota) return [];
    const q = termoMencao.toLowerCase();
    return participantes.filter((p) => p.nome.toLowerCase().includes(q)).slice(0, 6);
  }, [termoMencao, participantes, modoNota]);

  const aMencionar = sugestoes.length > 0;

  // A escolha volta ao topo sempre que a lista muda - senão a seta ficava
  // apontada para uma posição que já não existe.
  useEffect(() => setEscolhida(0), [termoMencao]);

  /**
   * Escolher uma mensagem para responder põe logo o cursor na caixa.
   *
   * O duplo clique marcava a citação e deixava o foco onde estava: era preciso
   * um terceiro clique, dentro da caixa, antes de conseguir escrever.
   *
   * Sair do modo nota faz parte do mesmo gesto - responder a uma mensagem é
   * falar com o cliente, e a nota interna nem sequer mostra a citação.
   */
  useEffect(() => {
    if (!aCitar) return;
    setModoNota(false);
    caixaTexto.current?.focus();
  }, [aCitar]);

  /**
   * Descobre se o cursor está logo a seguir a um "@" - é isso que abre a
   * lista. Exige começo de texto ou espaço antes, para um e-mail escrito na
   * caixa não disparar o seletor.
   */
  function detetarMencao(valor, cursor) {
    if (participantes.length === 0) return setTermoMencao(null);
    const antes = valor.slice(0, cursor);
    const achado = /(?:^|\s)@([\p{L}\p{N}_]*)$/u.exec(antes);
    setTermoMencao(achado ? achado[1] : null);
  }

  function aoEscrever(e) {
    setTexto(e.target.value);
    detetarMencao(e.target.value, e.target.selectionStart ?? e.target.value.length);
  }

  /** Troca o "@parcial" que está a ser escrito pelo rótulo da pessoa. */
  function escolherMencao(pessoa) {
    const el = caixaTexto.current;
    const cursor = el?.selectionStart ?? texto.length;
    const antes = texto.slice(0, cursor);
    const inicio = antes.lastIndexOf('@');
    if (inicio < 0) return;

    const jaExiste = mencoes.find((m) => m.id === pessoa.id);
    const rotulo =
      jaExiste?.rotulo ?? rotuloDe(pessoa.nome, pessoa.id, new Set(mencoes.map((m) => m.rotulo)));

    const novo = `${texto.slice(0, inicio)}${rotulo} ${texto.slice(cursor)}`;
    setTexto(novo);
    if (!jaExiste) setMencoes((prev) => [...prev, { rotulo, id: pessoa.id }]);
    setTermoMencao(null);

    requestAnimationFrame(() => {
      el?.focus();
      const pos = inicio + rotulo.length + 1;
      el?.setSelectionRange(pos, pos);
    });
  }

  async function escolherArquivo(e) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;

    setSubindo(true);
    try {
      setAnexo(await api.subirArquivo(arquivo));
    } catch (err) {
      alert(err.message);
    } finally {
      setSubindo(false);
    }
  }

  async function submeter(e) {
    e.preventDefault();
    const conteudo = texto.trim();
    if ((!conteudo && !anexo) || enviando) return;

    setEnviando(true);
    try {
      if (modoNota) {
        await onNota(conteudo);
      } else {
        // Os rótulos "@Fulano" só existem aqui dentro; o que sai é o
        // identificador do WhatsApp mais a lista de quem marcar.
        const { texto: conteudoFinal, mentions } = resolverMencoes(conteudo, mencoes);
        await onEnviar({
          content: conteudoFinal,
          mentions,
          mediaPath: anexo?.path ?? null,
          mediaMimetype: anexo?.mimetype ?? null,
          filename: anexo?.filename ?? null,
        });
      }
      setTexto('');
      setAnexo(null);
      setMencoes([]);
      setTermoMencao(null);
    } catch {
      // O erro já foi mostrado pelo hook; o texto fica pra não se perder.
    } finally {
      setEnviando(false);
    }
  }

  /**
   * Insere o emoji ONDE o cursor está, não no fim: quem já escreveu a frase
   * toda e quer um emoji no meio não deveria ter de recortar e colar.
   */
  function inserirEmoji(emoji) {
    const el = caixaTexto.current;
    const ini = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    const novo = texto.slice(0, ini) + emoji + texto.slice(fim);
    setTexto(novo);
    setEmojis(false);
    // Devolve o foco e põe o cursor depois do emoji inserido.
    requestAnimationFrame(() => {
      el?.focus();
      const pos = ini + emoji.length;
      el?.setSelectionRange(pos, pos);
    });
  }

  /**
   * Enter envia, Shift+Enter quebra linha - exceto com a lista de menções
   * aberta, onde as mesmas teclas pertencem à lista. Enviar a meio de
   * escolher alguém seria mandar "@luc" para o grupo.
   */
  function aoTeclar(e) {
    if (aMencionar) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        return setEscolhida((i) => (i + 1) % sugestoes.length);
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        return setEscolhida((i) => (i - 1 + sugestoes.length) % sugestoes.length);
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return escolherMencao(sugestoes[escolhida]);
      }
      if (e.key === 'Escape') {
        // Não deixa subir: por cima está a conversa, que fecharia no Esc.
        e.preventDefault();
        e.stopPropagation();
        return setTermoMencao(null);
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submeter(e);
    }
  }

  return (
    <form
      onSubmit={submeter}
      className={cn(
        'relative border-t p-1.5 pb-[max(6px,env(safe-area-inset-bottom))] backdrop-blur transition-colors lg:p-2 lg:px-6 lg:py-3',
        modoNota ? 'border-warning/40 bg-warning/10' : 'border-border bg-chat-bar/90',
      )}
    >
      {aCitar && !modoNota && (
        <div className="mb-2 flex items-start gap-2 rounded-md border-l-2 border-accent bg-surface-2 px-2 py-1.5 text-xs">
          <CornerUpLeft size={12} className="mt-0.5 shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-accent">
              {/* Em grupo, "ao cliente" não diz nada - há vinte pessoas lá
                  dentro e é preciso saber a qual delas se está a responder. */}
              Respondendo{' '}
              {aCitar.sender_type === 'AGENT'
                ? 'à sua mensagem'
                : (aCitar.author_name ?? 'ao cliente')}
            </span>
            <span className="block truncate font-normal text-muted">
              {aCitar.content || 'Anexo'}
            </span>
          </span>
          <button type="button" onClick={onCancelarCitacao} aria-label="Cancelar citação">
            <X size={13} className="text-muted hover:text-danger" />
          </button>
        </div>
      )}

      {anexo && !modoNota && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-accent/10 px-2 py-1.5 text-[11px]">
          <Paperclip size={12} />
          <span className="min-w-0 flex-1 truncate font-medium">{anexo.filename}</span>
          <button type="button" onClick={() => setAnexo(null)} aria-label="Remover anexo">
            <X size={13} className="text-muted hover:text-danger" />
          </button>
        </div>
      )}

      {/* Lista de quem marcar. Só aparece em grupo, e só com alguém a bater
          com o que está a ser escrito depois do "@". */}
      {aMencionar && (
        <div
          data-camada="mencao"
          className="absolute bottom-[calc(100%-4px)] left-2 z-30 w-[min(280px,calc(100vw-24px))] animate-pop-in overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-pop lg:left-6"
        >
          {sugestoes.map((p, i) => (
            <button
              key={p.id}
              type="button"
              // `mousedown` e não `click`: o clique tira o foco da caixa de
              // texto primeiro, e aí o cursor que usamos para inserir já se
              // perdeu.
              onMouseDown={(e) => {
                e.preventDefault();
                escolherMencao(p);
              }}
              onMouseEnter={() => setEscolhida(i)}
              className={cn(
                'flex w-full items-center gap-2 px-2.5 py-1.5 text-left',
                i === escolhida ? 'bg-accent/10' : 'hover:bg-surface-2',
              )}
            >
              <Avatar nome={p.nome} chave={p.id} foto={p.avatar} size={24} />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold">{p.nome}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1">
        <button
          type="button"
          onClick={() => setModoNota((v) => !v)}
          disabled={desativado}
          title={
            modoNota ? 'Voltar a responder o cliente' : 'Escrever nota interna (o cliente não vê)'
          }
          className={cn(
            'flex h-11 w-11 lg:h-9 lg:w-9 shrink-0 items-center justify-center rounded-xl transition disabled:opacity-40',
            modoNota
              ? 'bg-warning text-on-accent'
              : 'text-muted hover:bg-surface-2 hover:text-warning ',
          )}
        >
          <Lock size={15} />
        </button>

        {!modoNota && (
          <>
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setEmojis((v) => !v)}
                disabled={desativado}
                title="Emoji"
                aria-expanded={emojis}
                className={cn(
                  'flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center rounded-xl transition disabled:opacity-40',
                  emojis
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted hover:bg-surface-2 hover:text-accent',
                )}
              >
                <Smile size={16} />
              </button>
              {emojis && (
                <EmojiPicker onEscolher={inserirEmoji} onFechar={() => setEmojis(false)} />
              )}
            </div>

            <button
              type="button"
              onClick={() => inputArquivo.current?.click()}
              disabled={desativado || subindo}
              title="Anexar arquivo"
              className="flex h-11 w-11 lg:h-9 lg:w-9 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-accent disabled:opacity-40"
            >
              {subindo ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
            </button>
            <input
              ref={inputArquivo}
              type="file"
              onChange={escolherArquivo}
              className="hidden"
              accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
            />
          </>
        )}

        <textarea
          ref={caixaTexto}
          rows={1}
          value={texto}
          onChange={aoEscrever}
          onKeyDown={aoTeclar}
          // Mover o cursor com o teclado ou o rato também muda se estamos (ou
          // não) a escrever uma menção.
          onSelect={(e) => detetarMencao(texto, e.target.selectionStart ?? 0)}
          onBlur={() => setTermoMencao(null)}
          disabled={desativado}
          placeholder={
            desativado
              ? 'Conversa encerrada — reabra para responder'
              : modoNota
                ? 'Nota interna: só a equipe vê...'
                : participantes.length > 0
                  ? 'Escreva uma mensagem... (@ marca alguém)'
                  : 'Escreva uma mensagem...'
          }
          className={cn(
            // 16px no telemovel nao e gosto: abaixo disso o Safari do iOS
            // aproxima a pagina ao focar o campo e nunca mais volta ao zoom
            // anterior - escreve-se uma mensagem e fica-se com a interface
            // ampliada. A partir do `lg` volta aos 14px do design.
            'max-h-28 min-h-[44px] flex-1 resize-y rounded-xl border px-3 py-2 text-base outline-none transition disabled:opacity-50 lg:max-h-40 lg:min-h-[42px] lg:py-2.5 lg:text-sm',
            modoNota
              ? 'border-warning/50 bg-surface focus:border-warning'
              : 'border-border bg-surface focus:border-accent',
          )}
        />

        <button
          type="submit"
          disabled={desativado || enviando || (!texto.trim() && !anexo)}
          className={cn(
            'flex h-11 w-11 lg:h-9 lg:w-9 shrink-0 items-center justify-center rounded-xl text-on-accent shadow transition hover:brightness-110 disabled:opacity-40',
            modoNota ? 'bg-warning' : 'bg-accent',
          )}
        >
          {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
    </form>
  );
}
