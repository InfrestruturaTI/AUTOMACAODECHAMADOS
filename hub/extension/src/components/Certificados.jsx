import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Loader2, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';

const CAMPO =
  'h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent';
const BOTAO_TOQUE = 'inline-flex h-11 w-11 items-center justify-center rounded-lg transition';

/**
 * Faixas de urgencia.
 *
 * 30 dias e o prazo real de quem resolve isto: emitir um A1 novo passa por
 * agendar validacao com a certificadora, e deixar para a ultima semana e como
 * nao ter avisado. Abaixo de 7 dias vira vermelho porque ja e risco de a loja
 * parar de emitir nota.
 */
function faixa(dias) {
  if (dias < 0) return { rotulo: 'Vencido', classe: 'bg-danger text-white', barra: 'bg-danger' };
  if (dias <= 7) return { rotulo: `${dias}d`, classe: 'bg-danger/15 text-danger', barra: 'bg-danger' };
  if (dias <= 30) return { rotulo: `${dias}d`, classe: 'bg-warning/20 text-warning', barra: 'bg-warning' };
  return { rotulo: `${dias}d`, classe: 'bg-success/15 text-success', barra: 'bg-success' };
}

/** `2027-02-10` -> `10/02/2027`, sem passar por Date (que desloca por fuso). */
function formatarData(iso) {
  const [a, m, d] = String(iso ?? '').slice(0, 10).split('-');
  return a ? `${d}/${m}/${a}` : '—';
}

const VAZIO = { sigla: '', loja: '', cnpj: '', expires_at: '', observacao: '' };

/**
 * Vencimento dos certificados digitais das lojas.
 *
 * Veio de uma planilha que circulava por WhatsApp - onde ninguem olha ate o
 * caixa travar. Aqui a lista ja chega ordenada pelo que vence primeiro.
 */
export default function Certificados({ usuario, onVoltar }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [aCriar, setACriar] = useState(false);
  const [form, setForm] = useState(VAZIO);
  const [emEdicao, setEmEdicao] = useState(null);
  const [rascunho, setRascunho] = useState(VAZIO);

  const admin = usuario?.role === 'ADMIN';

  const carregar = useCallback(async () => {
    try {
      const { certificados } = await api.certificados();
      setLista(certificados);
    } catch (err) {
      setErro(err.message);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function executar(acao) {
    setGuardando(true);
    setErro(null);
    try {
      await acao();
      await carregar();
      return true;
    } catch (err) {
      setErro(err.message);
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function criar(e) {
    e.preventDefault();
    const ok = await executar(() =>
      api.criarCertificado({
        sigla: form.sigla,
        loja: form.loja || null,
        cnpj: form.cnpj || null,
        expires_at: form.expires_at,
        observacao: form.observacao || null,
      }),
    );
    if (ok) {
      setForm(VAZIO);
      setACriar(false);
    }
  }

  async function guardar(c) {
    const campos = {};
    for (const k of ['sigla', 'loja', 'cnpj', 'expires_at', 'observacao']) {
      const atual = k === 'expires_at' ? String(c[k] ?? '').slice(0, 10) : (c[k] ?? '');
      if ((rascunho[k] ?? '') !== atual) campos[k] = rascunho[k] || null;
    }
    if (!Object.keys(campos).length) return setEmEdicao(null);
    const ok = await executar(() => api.editarCertificado(c.id, campos));
    if (ok) setEmEdicao(null);
  }

  async function apagar(c) {
    if (!window.confirm(`Remover o certificado de ${c.sigla} da lista?`)) return;
    const ok = await executar(() => api.apagarCertificado(c.id));
    if (ok) setEmEdicao(null);
  }

  const vencidos = (lista ?? []).filter((c) => c.dias < 0).length;
  const vencendo = (lista ?? []).filter((c) => c.dias >= 0 && c.dias <= 30).length;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-1 border-b border-border px-1 py-1.5 lg:px-3">
        <button
          onClick={onVoltar}
          aria-label="Voltar"
          className={cn(BOTAO_TOQUE, 'text-muted hover:bg-surface-2')}
        >
          <ArrowLeft size={18} />
        </button>
        <h2 className="flex flex-1 items-center gap-2 text-sm font-bold">
          <ShieldCheck size={15} />
          Certificados
        </h2>
        {admin && (
          <button
            onClick={() => {
              setACriar((v) => !v);
              setEmEdicao(null);
            }}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-white transition hover:brightness-110"
          >
            <Plus size={14} />
            Novo
          </button>
        )}
      </header>

      {lista && (vencidos > 0 || vencendo > 0) && (
        <p
          className={cn(
            'border-b px-3 py-2 text-xs font-semibold',
            vencidos ? 'border-danger/40 bg-danger/10 text-danger' : 'border-warning/40 bg-warning/10 text-warning',
          )}
        >
          {vencidos > 0 && `${vencidos} vencido${vencidos > 1 ? 's' : ''}`}
          {vencidos > 0 && vencendo > 0 && ' · '}
          {vencendo > 0 && `${vencendo} vence${vencendo > 1 ? 'm' : ''} em até 30 dias`}
        </p>
      )}

      {erro && (
        <p className="border-b border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
          {erro}
        </p>
      )}

      {aCriar && admin && (
        <form onSubmit={criar} className="animate-slide-up space-y-2 border-b border-border bg-surface-2 p-3">
          <input
            value={form.sigla}
            onChange={(e) => setForm({ ...form, sigla: e.target.value })}
            placeholder="Sigla da loja (ex.: NZAC)"
            required
            className={CAMPO}
          />
          <input
            type="date"
            value={form.expires_at}
            onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
            required
            className={CAMPO}
          />
          <input
            value={form.cnpj}
            onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
            placeholder="CNPJ (opcional)"
            className={CAMPO}
          />
          <input
            value={form.loja}
            onChange={(e) => setForm({ ...form, loja: e.target.value })}
            placeholder="Nome da loja (opcional)"
            className={CAMPO}
          />
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-accent text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {guardando && <Loader2 size={14} className="animate-spin" />}
            Adicionar
          </button>
        </form>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!lista ? (
          <div className="flex h-full items-center justify-center text-muted">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : lista.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-muted">Nenhum certificado cadastrado.</p>
        ) : (
          <div className="divide-y divide-border">
            {lista.map((c) => {
              const f = faixa(c.dias);
              const aEditar = emEdicao === c.id;
              return (
                <div key={c.id} className="px-2 lg:px-3">
                  <div className="flex items-center gap-2.5 py-2">
                    <span className={cn('h-8 w-1 shrink-0 rounded-full', f.barra)} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-bold">
                        {c.sigla}
                        <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold', f.classe)}>
                          {f.rotulo}
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted">
                        {formatarData(c.expires_at)}
                        {c.cnpj ? ` · ${c.cnpj}` : ''}
                        {c.loja ? ` · ${c.loja}` : ''}
                      </p>
                    </div>
                    {admin && (
                      <button
                        onClick={() => {
                          if (aEditar) return setEmEdicao(null);
                          setEmEdicao(c.id);
                          setRascunho({
                            sigla: c.sigla ?? '',
                            loja: c.loja ?? '',
                            cnpj: c.cnpj ?? '',
                            expires_at: String(c.expires_at ?? '').slice(0, 10),
                            observacao: c.observacao ?? '',
                          });
                          setErro(null);
                        }}
                        aria-label={aEditar ? `Fechar ${c.sigla}` : `Editar ${c.sigla}`}
                        className={cn(BOTAO_TOQUE, 'shrink-0 text-muted hover:bg-surface-2')}
                      >
                        {aEditar ? <X size={17} /> : <Plus size={16} className="rotate-45" />}
                      </button>
                    )}
                  </div>

                  {aEditar && (
                    <div className="animate-slide-up space-y-2 pb-3">
                      <input
                        value={rascunho.sigla}
                        onChange={(e) => setRascunho({ ...rascunho, sigla: e.target.value })}
                        placeholder="Sigla"
                        className={CAMPO}
                      />
                      <input
                        type="date"
                        value={rascunho.expires_at}
                        onChange={(e) => setRascunho({ ...rascunho, expires_at: e.target.value })}
                        className={CAMPO}
                      />
                      <input
                        value={rascunho.cnpj}
                        onChange={(e) => setRascunho({ ...rascunho, cnpj: e.target.value })}
                        placeholder="CNPJ"
                        className={CAMPO}
                      />
                      <input
                        value={rascunho.loja}
                        onChange={(e) => setRascunho({ ...rascunho, loja: e.target.value })}
                        placeholder="Nome da loja"
                        className={CAMPO}
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => guardar(c)}
                          disabled={guardando}
                          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                        >
                          {guardando ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
                          Guardar
                        </button>
                        <button
                          onClick={() => apagar(c)}
                          disabled={guardando}
                          aria-label={`Remover ${c.sigla}`}
                          className={cn(BOTAO_TOQUE, 'border border-danger/40 text-danger hover:bg-danger/10 disabled:opacity-50')}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!admin && lista?.length > 0 && (
          <p className="px-4 py-3 text-xs leading-relaxed text-muted">
            Só administradores podem alterar esta lista.
          </p>
        )}
      </div>
    </div>
  );
}
