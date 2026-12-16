import { useEffect, useRef, useState } from 'react';
import { X, Send, Loader2, CheckCircle2, AlertTriangle, Users, WifiOff } from 'lucide-react';
import SeletorGrupos from './SeletorGrupos';

/**
 * Modal do botao "Validar despausas": manda a mesma mensagem em todos os grupos
 * mapeados.
 *
 * Mostra o texto exato e a lista de grupos ANTES de enviar. Mensagem em grupo de
 * trabalho nao tem como desfazer, entao ninguem dispara no escuro.
 */
export default function BroadcastModal({ open, onClose, dados, onEnviar, onTeste }) {
  const [mensagem, setMensagem] = useState('');
  const [destinos, setDestinos] = useState([]);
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
    setMensagem(dadosRef.current?.mensagemPadrao ?? '');
    // Abre com todos marcados: o disparo sempre foi pra lista inteira, e quem
    // quer mandar so pra alguns desmarca o resto.
    setDestinos((dadosRef.current?.grupos ?? []).map((g) => g.id));
    setNumeroTeste(dadosRef.current?.numeroTeste ?? '');
    setErro(null);
    setTesteOk(null);
    setResultado(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const grupos = dados?.grupos ?? [];
  const whatsappOk = dados?.whatsappOk !== false;
  const podeEnviar = mensagem.trim().length > 0 && destinos.length > 0 && whatsappOk;

  async function enviar() {
    setEnviando(true);
    setErro(null);
    try {
      setResultado(await onEnviar(mensagem.trim(), destinos));
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  }

  async function testar() {
    setTestando(true);
    setErro(null);
    setTesteOk(null);
    try {
      await onTeste(numeroTeste, mensagem.trim());
      setTesteOk(numeroTeste);
    } catch (e) {
      setErro(e.message);
    } finally {
      setTestando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-md" onClick={onClose} />

      <div className="relative my-auto w-full max-w-lg rounded-2xl border border-white/40 bg-white/70 shadow-2xl shadow-slate-900/20 backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/20" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200/60 px-6 py-4 dark:border-slate-700/50">
          <div>
            <h2 className="text-base font-bold tracking-tight">Validar despausas</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <Users size={12} />
              {grupos.length} grupo{grupos.length > 1 ? 's' : ''} mapeado{grupos.length > 1 ? 's' : ''}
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
            <Resultado resultado={resultado} />
          ) : (
            <>
              {!whatsappOk && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50/70 px-3 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  <WifiOff size={15} className="mt-0.5 shrink-0" />
                  WhatsApp desconectado. Reconecte a sessao antes de disparar — nada seria entregue.
                </div>
              )}

              <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Mensagem
              </label>
              <textarea
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                rows={6}
                className="w-full resize-y rounded-xl border border-slate-300/70 bg-white/70 px-3.5 py-2.5 text-sm leading-relaxed shadow-sm outline-none transition focus:border-indigo-400 dark:border-slate-600/70 dark:bg-slate-800/60"
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Vai exatamente assim, uma mensagem por grupo, com pausa entre os envios.
              </p>

              {/* Teste antes do disparo: mandar pra 15 grupos de trabalho nao tem
                  como desfazer, conferir o texto num numero so e barato. */}
              <div className="mt-4 rounded-xl border border-slate-200/70 bg-white/50 p-3 dark:border-slate-700/50 dark:bg-slate-800/40">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Testar antes
                </p>
                <div className="flex gap-2">
                  <input
                    value={numeroTeste}
                    onChange={(e) => setNumeroTeste(e.target.value)}
                    placeholder="61992127911"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300/70 bg-white/70 px-3 py-1.5 text-sm outline-none transition focus:border-indigo-400 dark:border-slate-600/70 dark:bg-slate-800/60"
                  />
                  <button
                    onClick={testar}
                    disabled={testando || !numeroTeste.trim() || !mensagem.trim() || !whatsappOk}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300/70 px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-200/60 disabled:opacity-40 dark:border-slate-600/70 dark:hover:bg-slate-700/60"
                  >
                    {testando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    Enviar teste
                  </button>
                </div>
                {testeOk && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 size={13} />
                    Teste enviado para {testeOk}. Confere no WhatsApp antes de disparar.
                  </p>
                )}
              </div>

              <p className="mt-4 mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Destinos
              </p>
              <SeletorGrupos grupos={grupos} selecionados={destinos} onChange={setDestinos} />

              {erro && (
                <p className="mt-3 flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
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
              onClick={enviar}
              disabled={!podeEnviar || enviando}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {enviando ? `Enviando...` : `Enviar para ${destinos.length}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Resultado({ resultado }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={16} />
        Enviada para {resultado.enviados.length} de {resultado.total} grupos
      </p>

      {resultado.falhas.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-500/20 dark:bg-red-500/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
            <AlertTriangle size={13} />
            {resultado.falhas.length} falharam
          </p>
          {resultado.falhas.map((f) => (
            <p key={f.label} className="mt-1 text-xs text-red-600 dark:text-red-400">
              {f.label}: {String(f.erro).slice(0, 80)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
