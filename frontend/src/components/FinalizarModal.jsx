import { useEffect, useMemo, useRef, useState } from 'react';
import { X, ChevronDown, Check, Loader2, CheckCircle2, AlertTriangle, Users, Sparkles } from 'lucide-react';
import { sugerirMotivo } from '../api';

/**
 * Modal do botao "Finalizar chamados": escolhe de 1 a 2 responsaveis e fecha
 * todos os chamados abertos, dividindo entre eles. Automatiza o que o time
 * fazia na mao, um por um.
 *
 * Mostra a lista do que vai ser fechado ANTES de confirmar - fechamento em lote
 * e irreversivel pelo painel, entao ninguem deve apertar no escuro.
 *
 * Motivo e obrigatorio POR CHAMADO: o operador que esta assumindo a
 * responsabilidade de cada chamado precisa escrever por que ele existiu -
 * o botao "Finalizar" so libera quando todo chamado aberto tem seu motivo
 * preenchido (ver `motivosCompletos`).
 *
 * O botao de raio (Sparkles) pede um RASCUNHO de motivo pra IA, mas ele nunca
 * entra sozinho no campo: so conta depois que alguem clica "Aprovar" (ver
 * `aprovarSugestao`), e a confirmacao final grava quem aprovou junto do texto
 * (ver `confirmar` - a assinatura usa a MESMA distribuicao round-robin do
 * backend, calculada na hora de confirmar pra nao citar o nome errado se a
 * selecao de responsaveis mudar depois de aprovar).
 */
export default function FinalizarModal({ open, onClose, users, abertos, min, max, iniciais, onConfirm }) {
  const [selecionados, setSelecionados] = useState(iniciais ?? []);
  // Motivo digitado por chamado - chave = ticket_number. Obrigatorio pra
  // todos antes de poder confirmar (ver `motivosCompletos` abaixo).
  const [motivos, setMotivos] = useState({});
  // Rascunho da IA por chamado, enquanto nao e aprovado nem descartado.
  const [sugestoes, setSugestoes] = useState({});
  // Chamados cujo motivo ATUAL e exatamente a sugestao da IA, ja aprovada -
  // editar o texto a mao tira o chamado daqui (ver atualizarMotivo). So o que
  // estiver aqui no momento de confirmar ganha a assinatura "aprovada por
  // fulano" (ver confirmar()).
  const [iaAprovados, setIaAprovados] = useState(() => new Set());
  const [dropdownAberto, setDropdownAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const [resultado, setResultado] = useState(null);
  const dropdownRef = useRef(null);

  // `iniciais` chega como array novo a cada broadcast de status (SSE), e ter ele
  // na lista de dependencias abaixo fazia o efeito rodar no meio da interacao,
  // APAGANDO o que a pessoa tinha acabado de marcar. Guardado em ref: o valor
  // fica atualizado, mas nao dispara o efeito.
  const iniciaisRef = useRef(iniciais);
  iniciaisRef.current = iniciais;

  // So reseta ao ABRIR o modal.
  useEffect(() => {
    if (!open) return;
    setSelecionados(iniciaisRef.current ?? []);
    setMotivos({});
    setSugestoes({});
    setIaAprovados(new Set());
    setErro(null);
    setResultado(null);
    setDropdownAberto(false);
  }, [open]);

  // Esc fecha, e clique fora fecha o dropdown - sem isso o dropdown fica preso
  // aberto por cima do resto do modal.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (dropdownAberto) setDropdownAberto(false);
        else onClose();
      }
    };
    const onClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownAberto(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, dropdownAberto, onClose]);

  const nomePor = useMemo(() => Object.fromEntries((users ?? []).map((u) => [u.id, u.name])), [users]);
  const cheio = selecionados.length >= max;
  // Todo chamado aberto precisa do proprio motivo preenchido - e o que torna
  // a finalizacao em lote obrigatoria por chamado, nao um texto unico solto.
  const motivosCompletos = (abertos?.chamados ?? []).every((c) => (motivos[c.ticket_number] ?? '').trim());
  const valido = selecionados.length >= min && selecionados.length <= max && motivosCompletos;

  function toggle(id) {
    setErro(null);
    setSelecionados((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= max) return prev; // trava no maximo em vez de trocar sozinho
      return [...prev, id];
    });
  }

  /**
   * Quem vai ficar responsavel pelo chamado NESSE indice da lista, pela mesma
   * conta de round-robin que o backend usa pra distribuir (ver
   * finalizeOpenTickets em ticketClosingService.js: `responsaveis[i % len]`).
   * Calculado de novo na hora de confirmar (nao no clique do "Aprovar") pra
   * nao assinar o nome errado se a selecao de responsaveis mudar depois.
   */
  function responsavelDoIndice(indice) {
    if (selecionados.length === 0) return null;
    return nomePor[selecionados[indice % selecionados.length]] ?? null;
  }

  function atualizarMotivo(ticketNumber, texto) {
    setErro(null);
    setMotivos((prev) => ({ ...prev, [ticketNumber]: texto }));
    // Editar a mao tira a assinatura: o texto deixou de ser exatamente o que a
    // IA sugeriu e aprovou, entao nao e mais "sugestao aprovada sem alteracao".
    setIaAprovados((prev) => {
      if (!prev.has(ticketNumber)) return prev;
      const proximo = new Set(prev);
      proximo.delete(ticketNumber);
      return proximo;
    });
  }

  async function pedirSugestao(ticketNumber) {
    setSugestoes((prev) => ({ ...prev, [ticketNumber]: { carregando: true, texto: null, erro: null } }));
    try {
      const { sugestao } = await sugerirMotivo(ticketNumber);
      setSugestoes((prev) => ({ ...prev, [ticketNumber]: { carregando: false, texto: sugestao, erro: null } }));
    } catch (e) {
      setSugestoes((prev) => ({ ...prev, [ticketNumber]: { carregando: false, texto: null, erro: e.message } }));
    }
  }

  function aprovarSugestao(ticketNumber) {
    const texto = sugestoes[ticketNumber]?.texto;
    if (!texto) return;
    setErro(null);
    setMotivos((prev) => ({ ...prev, [ticketNumber]: texto }));
    setIaAprovados((prev) => new Set(prev).add(ticketNumber));
    setSugestoes((prev) => {
      const proximo = { ...prev };
      delete proximo[ticketNumber];
      return proximo;
    });
  }

  function descartarSugestao(ticketNumber) {
    setSugestoes((prev) => {
      const proximo = { ...prev };
      delete proximo[ticketNumber];
      return proximo;
    });
  }

  async function confirmar() {
    if (selecionados.length < min || selecionados.length > max) {
      return setErro(`Selecione de ${min} a ${max} responsaveis.`);
    }
    if (!motivosCompletos) {
      return setErro('Preencha o motivo de todos os chamados antes de finalizar.');
    }
    setEnviando(true);
    setErro(null);
    try {
      // So aqui entra a assinatura "aprovada por fulano" - calculada com a
      // selecao FINAL de responsaveis, nao a de quando o "Aprovar" foi clicado.
      const motivosFinais = Object.fromEntries(
        (abertos?.chamados ?? []).map((c, i) => {
          const texto = motivos[c.ticket_number] ?? '';
          if (!iaAprovados.has(c.ticket_number)) return [c.ticket_number, texto];
          const responsavel = responsavelDoIndice(i) ?? 'responsavel nao identificado';
          return [c.ticket_number, `${texto} (Sugestão de IA aprovada por ${responsavel})`];
        })
      );
      setResultado(await onConfirm(selecionados, motivosFinais));
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  }

  if (!open) return null;

  const total = abertos?.total ?? 0;

  // O container rola (overflow-y-auto) e o card se centraliza com my-auto: se o
  // dropdown aberto passar da altura da tela, da pra rolar ate ele em vez de
  // ficar com opcao inalcancavel embaixo.
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4">
      {/* vidro: escurece e desfoca o painel atras. `fixed` (nao `absolute`) pra
          cobrir a tela inteira mesmo quando o container esta rolado. */}
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-md" onClick={onClose} />

      {/* SEM overflow-hidden: com ele, a lista do dropdown (que e absoluta e
          desce alem do rodape) era CORTADA, e as ultimas opcoes ficavam
          invisiveis e sem como clicar. */}
      <div className="relative my-auto w-full max-w-lg rounded-2xl border border-white/40 bg-white/70 shadow-2xl shadow-slate-900/20 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70">
        {/* brilho no topo, pra dar o acabamento de vidro */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/20" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <div>
            <h2 className="text-base font-bold tracking-tight">Finalizar chamados</h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {total === 0
                ? 'Nenhum chamado aberto no momento.'
                : `${total} chamado${total > 1 ? 's' : ''} aberto${total > 1 ? 's' : ''} vai ser finalizado e distribuido.`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5">
          {resultado ? (
            <Resultado resultado={resultado} nomePor={nomePor} />
          ) : (
            <>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Users size={13} />
                Responsaveis ({min} a {max})
              </label>

              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setDropdownAberto((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-300/70 bg-white/70 px-3.5 py-2.5 text-left text-sm shadow-sm transition hover:border-slate-400 dark:border-slate-600/70 dark:bg-slate-800/60 dark:hover:border-slate-500"
                >
                  <span className={selecionados.length ? '' : 'text-slate-400 dark:text-slate-500'}>
                    {selecionados.length
                      ? selecionados.map((id) => nomePor[id] ?? id).join('  •  ')
                      : 'Selecione quem assume os chamados'}
                  </span>
                  <ChevronDown size={16} className={`shrink-0 transition ${dropdownAberto ? 'rotate-180' : ''}`} />
                </button>

                {dropdownAberto && (
                  <div className="absolute z-30 mt-2 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-slate-600 dark:bg-slate-800">
                    {(users ?? []).length === 0 && (
                      <p className="px-3 py-2 text-xs text-slate-500">Nenhum usuario disponivel.</p>
                    )}
                    {(users ?? []).map((u) => {
                      const marcado = selecionados.includes(u.id);
                      const bloqueado = !marcado && cheio;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          disabled={bloqueado}
                          onClick={() => toggle(u.id)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition ${
                            bloqueado
                              ? 'cursor-not-allowed opacity-40'
                              : 'hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              marcado
                                ? 'border-indigo-500 bg-indigo-500 text-white'
                                : 'border-slate-400 dark:border-slate-500'
                            }`}
                          >
                            {marcado && <Check size={12} strokeWidth={3} />}
                          </span>
                          {u.name}
                        </button>
                      );
                    })}
                    {cheio && (
                      <p className="px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
                        Maximo de {max} atingido. Desmarque alguem para trocar.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {selecionados.length === 2 && (
                <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                  Os chamados vao ser divididos alternadamente entre os dois.
                </p>
              )}

              {total > 0 && (
                <>
                  <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Motivo de cada chamado (obrigatorio)
                  </label>
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200/70 bg-white/50 p-2 dark:border-slate-700/50 dark:bg-slate-800/40">
                    {abertos.chamados.map((c) => {
                      const sugestao = sugestoes[c.ticket_number];
                      const aprovado = iaAprovados.has(c.ticket_number);
                      return (
                        <div key={c.ticket_number} className="rounded-lg border border-slate-200/60 bg-white/60 p-2 dark:border-slate-700/40 dark:bg-slate-800/30">
                          <div className="flex items-center justify-between gap-2 px-0.5">
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">#{c.ticket_number}</span>
                            <span className="truncate text-xs font-bold text-indigo-600 dark:text-indigo-400">
                              {c.loja ?? 'Loja não identificada'}
                            </span>
                          </div>
                          <p className="px-0.5 text-xs text-slate-600 dark:text-slate-400">
                            {(c.description ?? '').slice(0, 70) || 'sem descricao'}
                          </p>

                          <div className="mt-1.5 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={motivos[c.ticket_number] ?? ''}
                              onChange={(e) => atualizarMotivo(c.ticket_number, e.target.value)}
                              placeholder="Motivo do chamado"
                              className={`w-full rounded-lg border bg-white/80 px-2.5 py-1.5 text-xs shadow-sm transition focus:border-indigo-400 focus:outline-none dark:bg-slate-800/70 ${
                                aprovado ? 'border-emerald-400/70 dark:border-emerald-500/50' : 'border-slate-300/70 dark:border-slate-600/70'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => pedirSugestao(c.ticket_number)}
                              disabled={selecionados.length === 0 || sugestao?.carregando}
                              title={selecionados.length === 0 ? 'Selecione os responsaveis primeiro' : 'Pedir sugestao da IA'}
                              className="flex shrink-0 items-center gap-1 rounded-lg border border-violet-300/70 bg-violet-50/80 px-2 py-1.5 text-xs font-medium text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20"
                            >
                              {sugestao?.carregando ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                            </button>
                          </div>

                          {aprovado && (
                            <p className="mt-1 px-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                              ✓ Sugestão da IA aprovada - vai gravar com a assinatura de quem aprovar.
                            </p>
                          )}

                          {sugestao?.erro && (
                            <p className="mt-1 px-0.5 text-[11px] text-red-600 dark:text-red-400">{sugestao.erro}</p>
                          )}

                          {sugestao?.texto && (
                            <div className="mt-1.5 rounded-lg border border-violet-200/70 bg-violet-50/60 p-2 dark:border-violet-500/20 dark:bg-violet-500/10">
                              <p className="flex items-center gap-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                                <Sparkles size={11} /> Sugestão da IA (revise antes de aprovar)
                              </p>
                              <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">{sugestao.texto}</p>
                              <div className="mt-1.5 flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => aprovarSugestao(c.ticket_number)}
                                  className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                                >
                                  Aprovar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => descartarSugestao(c.ticket_number)}
                                  className="rounded-md border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700/60"
                                >
                                  Descartar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {erro && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
                  <AlertTriangle size={13} />
                  {erro}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700/60"
          >
            {resultado ? 'Fechar' : 'Cancelar'}
          </button>
          {!resultado && (
            <button
              onClick={confirmar}
              disabled={!valido || enviando || total === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {enviando && <Loader2 size={15} className="animate-spin" />}
              {enviando ? 'Finalizando...' : `Finalizar ${total || ''}`.trim()}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Resultado({ resultado, nomePor }) {
  const porResponsavel = resultado.fechados.reduce((acc, f) => {
    const nome = nomePor[f.responsavelId] ?? f.responsavelId;
    acc[nome] = (acc[nome] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={16} />
        {resultado.fechados.length} de {resultado.total} chamados finalizados
      </p>

      {Object.entries(porResponsavel).length > 0 && (
        <div className="mt-3 space-y-1">
          {Object.entries(porResponsavel).map(([nome, qtd]) => (
            <p key={nome} className="text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold">{nome}</span> — {qtd} chamado{qtd > 1 ? 's' : ''}
            </p>
          ))}
        </div>
      )}

      {resultado.falhas.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-500/20 dark:bg-red-500/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
            <AlertTriangle size={13} />
            {resultado.falhas.length} falharam
          </p>
          {resultado.falhas.map((f) => (
            <p key={f.ticket_number} className="mt-1 text-xs text-red-600 dark:text-red-400">
              #{f.ticket_number}: {String(f.erro).slice(0, 90)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
