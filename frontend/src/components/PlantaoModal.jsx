import { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  Sunrise,
  Moon,
  Users,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import SeletorGrupos from './SeletorGrupos';

/**
 * Modal da abertura (10h) e do encerramento (22h) do plantao.
 *
 * Os dois botoes usam este mesmo modal - muda o `tipo`. A abertura tem tres
 * mensagens (plantao, tablets, rupturas) com destinos diferentes; o
 * encerramento tem uma so. Cada bloco chega com o texto que o script mandaria
 * hoje, e da pra trocar a variacao, editar ou desmarcar antes de disparar.
 */
export default function PlantaoModal({ open, tipo, onClose, dados, onDisparar, onTeste }) {
  const [blocos, setBlocos] = useState([]);
  const [aberto, setAberto] = useState(null);
  const [numeroTeste, setNumeroTeste] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [testeOk, setTesteOk] = useState(null);
  const [erro, setErro] = useState(null);
  const [resultado, setResultado] = useState(null);

  const dadosRef = useRef(dados);
  dadosRef.current = dados;

  useEffect(() => {
    if (!open) return;
    const vindos = dadosRef.current?.blocos ?? [];
    setBlocos(
      vindos.map((b) => ({
        ...b,
        marcado: true,
        indice: b.escolhida ?? 0,
        mensagem: b.opcoes?.[b.escolhida ?? 0] ?? '',
        destinos: (b.grupos ?? []).map((g) => g.id),
      }))
    );
    setAberto(vindos[0]?.chave ?? null);
    setNumeroTeste(dadosRef.current?.numeroTeste ?? '');
    setErro(null);
    setTesteOk(null);
    setResultado(null);
  }, [open, tipo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && !enviando && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, enviando]);

  if (!open) return null;

  const abrindo = tipo === 'abrir';
  const whatsappOk = dados?.whatsappOk !== false;
  const marcados = blocos.filter((b) => b.marcado);
  const totalEnvios = marcados.reduce((soma, b) => soma + (b.destinos?.length ?? 0), 0);
  const podeEnviar =
    marcados.length > 0 &&
    marcados.every((b) => b.mensagem.trim() && b.destinos.length > 0) &&
    whatsappOk;

  // O intervalo entre mensagens e o que faz o disparo demorar - com 40 envios
  // sao uns 3 minutos, e quem aperta precisa saber disso antes.
  const intervalo = dados?.intervaloSegundos ?? { min: 3, max: 6 };
  const minutos = Math.max(1, Math.round((totalEnvios * ((intervalo.min + intervalo.max) / 2)) / 60));

  function alterar(chave, patch) {
    setBlocos((prev) => prev.map((b) => (b.chave === chave ? { ...b, ...patch } : b)));
  }

  async function acao(setLoading, fn) {
    setLoading(true);
    setErro(null);
    try {
      await fn();
    } catch (e) {
      setErro(e.message);
    } finally {
      setLoading(false);
    }
  }

  const disparar = () =>
    acao(setEnviando, async () => {
      setResultado(
        await onDisparar(
          marcados.map((b) => ({
            chave: b.chave,
            titulo: b.titulo,
            mensagem: b.mensagem.trim(),
            grupos: b.destinos,
          }))
        )
      );
    });

  const testar = () =>
    acao(setTestando, async () => {
      setTesteOk(null);
      const alvo = blocos.find((b) => b.chave === aberto) ?? marcados[0];
      if (!alvo) throw new Error('Nenhuma mensagem selecionada para testar.');
      await onTeste(numeroTeste, alvo.mensagem.trim());
      setTesteOk(`${numeroTeste} (${alvo.titulo})`);
    });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-md" onClick={onClose} />

      <div className="relative my-auto w-full max-w-2xl rounded-2xl border border-white/40 bg-white/70 shadow-2xl shadow-slate-900/20 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/20" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-lg ${
                abrindo
                  ? 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/25'
                  : 'bg-gradient-to-br from-indigo-500 to-violet-600 shadow-indigo-500/25'
              }`}
            >
              {abrindo ? <Sunrise size={17} /> : <Moon size={17} />}
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                {abrindo ? 'Abrir plantão' : 'Encerrar plantão'}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <Users size={12} />
                {dados?.responsaveis ?? '—'}
              </p>
            </div>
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
            <Resultado resultado={resultado} />
          ) : (
            <>
              {!whatsappOk && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50/70 px-3 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  <WifiOff size={15} className="mt-0.5 shrink-0" />
                  WhatsApp desconectado. Reconecte a sessao antes de disparar — nada seria entregue.
                </div>
              )}

              <div className="space-y-2">
                {blocos.map((b) => (
                  <Bloco
                    key={b.chave}
                    bloco={b}
                    expandido={aberto === b.chave}
                    onExpandir={() => setAberto(aberto === b.chave ? null : b.chave)}
                    onAlterar={(patch) => alterar(b.chave, patch)}
                  />
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-slate-200/70 bg-white/50 p-3 dark:border-slate-700/50 dark:bg-slate-800/40">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Testar antes
                </p>
                <div className="flex gap-2">
                  <input
                    value={numeroTeste}
                    onChange={(e) => setNumeroTeste(e.target.value)}
                    placeholder="61992127911"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300/70 bg-white/70 px-3 py-1.5 text-sm outline-none transition focus:border-amber-400 dark:border-slate-600/70 dark:bg-slate-800/60"
                  />
                  <button
                    onClick={testar}
                    disabled={testando || !numeroTeste.trim() || !whatsappOk}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300/70 px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-200/60 disabled:opacity-40 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
                  >
                    {testando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    Enviar teste
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Manda a mensagem que estiver aberta acima.
                </p>
                {testeOk && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 size={13} />
                    Teste enviado para {testeOk}.
                  </p>
                )}
              </div>

              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {totalEnvios} mensagem{totalEnvios === 1 ? '' : 's'} no total, com {intervalo.min}–{intervalo.max}s
                entre cada uma — leva uns {minutos} minuto{minutos === 1 ? '' : 's'}. Nao feche o painel durante o
                disparo.
              </p>
            </>
          )}

          {erro && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {erro}
            </p>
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
              onClick={disparar}
              disabled={!podeEnviar || enviando}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none ${
                abrindo
                  ? 'bg-amber-500 shadow-amber-500/25 hover:bg-amber-400'
                  : 'bg-indigo-600 shadow-indigo-500/25 hover:bg-indigo-500'
              }`}
            >
              {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {enviando ? 'Enviando...' : `Enviar ${totalEnvios} mensagens`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Bloco({ bloco, expandido, onExpandir, onAlterar }) {
  const desconhecidos = (bloco.grupos ?? []).filter((g) => !g.conhecido);

  return (
    <div
      className={`rounded-xl border transition ${
        bloco.marcado
          ? 'border-slate-200/70 bg-white/60 dark:border-slate-700/50 dark:bg-slate-800/40'
          : 'border-slate-200/50 bg-slate-50/50 opacity-60 dark:border-slate-700/30 dark:bg-slate-800/20'
      }`}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <input
          type="checkbox"
          checked={bloco.marcado}
          onChange={(e) => onAlterar({ marcado: e.target.checked })}
          className="h-4 w-4 shrink-0 accent-amber-500"
        />
        <button onClick={onExpandir} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          {expandido ? <ChevronDown size={14} className="shrink-0 text-slate-400" /> : <ChevronRight size={14} className="shrink-0 text-slate-400" />}
          <span className="truncate text-sm font-semibold">{bloco.titulo}</span>
          <span
            className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
              bloco.destinos?.length === 0
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'
            }`}
          >
            {bloco.destinos?.length ?? 0}/{bloco.grupos?.length ?? 0} grupos
          </span>
        </button>
      </div>

      {expandido && (
        <div className="border-t border-slate-200/60 px-3 py-3 dark:border-slate-700/40">
          {bloco.opcoes?.length > 1 && (
            <div className="mb-2 flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Versao</span>
              {bloco.opcoes.map((opcao, i) => (
                <button
                  key={i}
                  onClick={() => onAlterar({ indice: i, mensagem: opcao })}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    bloco.indice === i
                      ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-500 hover:text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                  }`}
                >
                  {i + 1}
                  {bloco.escolhida === i ? ' •' : ''}
                </button>
              ))}
              <span className="ml-1 text-[10px] text-slate-400">• = a que sairia hoje</span>
            </div>
          )}

          <textarea
            value={bloco.mensagem}
            onChange={(e) => onAlterar({ mensagem: e.target.value })}
            rows={10}
            className="w-full resize-y rounded-lg border border-slate-300/70 bg-white/70 px-3 py-2 font-mono text-[12px] leading-relaxed outline-none transition focus:border-amber-400 dark:border-slate-600/70 dark:bg-slate-800/60"
          />

          <p className="mt-2 mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Destinos</p>
          <SeletorGrupos
            grupos={bloco.grupos ?? []}
            selecionados={bloco.destinos ?? []}
            onChange={(destinos) => onAlterar({ destinos })}
            cor="amber"
          />

          {/* Grupo que o WhatsApp nao reconhece vai falhar no envio - melhor
              saber disso antes de apertar do que na lista de erros depois. */}
          {desconhecidos.length > 0 && (
            <p className="mt-1.5 flex items-start gap-1 text-[10px] text-amber-600 dark:text-amber-400">
              <AlertTriangle size={11} className="mt-0.5 shrink-0" />
              {desconhecidos.length} grupo(s) nao aparecem na sessao atual do WhatsApp e provavelmente vao falhar.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Resultado({ resultado }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={16} />
        {resultado.enviados} de {resultado.total} mensagens enviadas
      </p>

      <div className="mt-3 space-y-1">
        {resultado.porBloco.map((b) => (
          <div
            key={b.chave}
            className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-white/50 px-3 py-1.5 text-xs dark:border-slate-700/50 dark:bg-slate-800/40"
          >
            <span className="font-medium">{b.titulo}</span>
            <span className="tabular-nums text-slate-500">
              {b.enviados}/{b.total}
            </span>
          </div>
        ))}
      </div>

      {resultado.falhas.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-500/20 dark:bg-red-500/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
            <AlertTriangle size={13} />
            {resultado.falhas.length} falharam
          </p>
          {resultado.falhas.map((f, i) => (
            <p key={i} className="mt-1 text-xs text-red-600 dark:text-red-400">
              {f.bloco} → {f.label}: {String(f.erro).slice(0, 70)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
