import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  KeyRound,
  Loader2,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { cn } from '../lib/cn';

const COR_ESTADO = { ONLINE: 'bg-success', BUSY: 'bg-warning', OFFLINE: 'bg-muted' };
const TEXTO_ESTADO = { ONLINE: 'Disponível', BUSY: 'Ocupado', OFFLINE: 'Ausente' };

// 44px é o mínimo tocável das diretrizes de iOS e Android. Os ícones da lista
// ficavam em ~28px e no telemóvel erravam o alvo com frequência.
const BOTAO_TOQUE = 'inline-flex h-11 w-11 items-center justify-center rounded-lg transition';
const CAMPO = 'h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent';

/**
 * Gestao de atendentes: criar, editar, redefinir senha, desativar e apagar.
 *
 * Tudo aqui e so para ADMIN, e o backend recusa na mesma - esta tela apenas
 * nao mostra o que a pessoa nao pode fazer. As travas que importam (nao tirar
 * o proprio acesso, nao deixar a instalacao sem administrador) vivem na API,
 * porque sao de integridade e nao de interface.
 */
export default function Team({ usuario, onVoltar }) {
  const [users, setUsers] = useState(null);
  const [erro, setErro] = useState(null);
  const [aCriar, setACriar] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'AGENT' });
  const [guardando, setGuardando] = useState(false);
  // Uma linha de cada vez em edicao: duas abertas em paralelo no telemovel so
  // dao scroll e confusao sobre qual se esta a guardar.
  const [emEdicao, setEmEdicao] = useState(null);
  const [rascunho, setRascunho] = useState({});
  const [novaSenha, setNovaSenha] = useState('');

  const carregar = useCallback(async () => {
    try {
      const { users: lista } = await api.usuários();
      setUsers(lista);
    } catch (err) {
      setErro(err.message);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const admin = usuario?.role === 'ADMIN';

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
    const ok = await executar(() => api.criarUtilizador(form));
    if (ok) {
      setForm({ name: '', email: '', password: '', role: 'AGENT' });
      setACriar(false);
    }
  }

  function abrirEdicao(u) {
    setEmEdicao(u.id);
    setRascunho({ name: u.name, email: u.email, role: u.role });
    setNovaSenha('');
    setErro(null);
  }

  async function guardarEdicao(u) {
    // Só o que mudou vai no corpo: mandar o email igual faria a API correr a
    // verificação de duplicado contra o próprio utilizador sem necessidade.
    const campos = {};
    if (rascunho.name !== u.name) campos.name = rascunho.name;
    if (rascunho.email !== u.email) campos.email = rascunho.email;
    if (rascunho.role !== u.role) campos.role = rascunho.role;

    const ok = await executar(async () => {
      if (Object.keys(campos).length) await api.editarUtilizador(u.id, campos);
      if (novaSenha) await api.definirSenha(u.id, novaSenha);
    });
    if (ok) setEmEdicao(null);
  }

  async function alternarAtivo(u) {
    await executar(() => api.editarUtilizador(u.id, { active: !u.active }));
  }

  async function apagar(u) {
    const aviso =
      `Apagar ${u.name} em definitivo?\n\n` +
      `As conversas que atendeu PERDEM o nome de quem respondeu. ` +
      `Para tirar o acesso mantendo o histórico, use Desativar.`;
    if (!window.confirm(aviso)) return;
    const ok = await executar(() => api.apagarUtilizador(u.id));
    if (ok) setEmEdicao(null);
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-1 border-b border-border px-1 py-1.5 lg:px-3">
        <button onClick={onVoltar} aria-label="Voltar" className={cn(BOTAO_TOQUE, 'text-muted hover:bg-surface-2')}>
          <ArrowLeft size={18} />
        </button>
        <h2 className="flex flex-1 items-center gap-2 text-sm font-bold">
          <Users size={15} />
          Equipe
        </h2>
        {admin && (
          <button
            onClick={() => {
              setACriar((v) => !v);
              setEmEdicao(null);
            }}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-white transition hover:brightness-110"
          >
            <UserPlus size={14} />
            Novo
          </button>
        )}
      </header>

      {erro && (
        <p className="border-b border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
          {erro}
        </p>
      )}

      {aCriar && admin && (
        <form onSubmit={criar} className="animate-slide-up space-y-2 border-b border-border bg-surface-2 p-3">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nome"
            required
            className={CAMPO}
          />
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="E-mail"
            required
            className={CAMPO}
          />
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Senha (mínimo 8 caracteres)"
            minLength={8}
            required
            className={CAMPO}
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className={CAMPO}
          >
            <option value="AGENT">Atendente — responde conversas</option>
            <option value="ADMIN">Administrador — também gere contas</option>
          </select>
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-accent text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {guardando && <Loader2 size={14} className="animate-spin" />}
            Criar conta
          </button>
        </form>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!users ? (
          <div className="flex h-full items-center justify-center text-muted">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : (
          <div className="divide-y divide-border">
            {users.map((u) => {
              const aEditar = emEdicao === u.id;
              return (
                <div key={u.id} className={cn('px-2 py-1 lg:px-3', !u.active && 'opacity-55')}>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn('h-2 w-2 shrink-0 rounded-full', u.active ? (COR_ESTADO[u.status] ?? COR_ESTADO.OFFLINE) : 'bg-muted')}
                      title={u.active ? TEXTO_ESTADO[u.status] : 'Conta desativada'}
                    />
                    <div className="min-w-0 flex-1 py-1.5">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                        {u.name}
                        {u.role === 'ADMIN' && <Shield size={12} className="shrink-0 text-accent" />}
                        {u.id === usuario?.id && (
                          <span className="shrink-0 rounded bg-accent/15 px-1 text-[10px] font-bold text-accent">
                            você
                          </span>
                        )}
                        {!u.active && (
                          <span className="shrink-0 rounded bg-muted/20 px-1 text-[10px] font-bold text-muted">
                            inativo
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {u.email} · {u.active ? (TEXTO_ESTADO[u.status] ?? u.status) : 'sem acesso'}
                      </p>
                    </div>
                    {admin && (
                      <button
                        onClick={() => (aEditar ? setEmEdicao(null) : abrirEdicao(u))}
                        aria-label={aEditar ? `Fechar edição de ${u.name}` : `Editar ${u.name}`}
                        className={cn(BOTAO_TOQUE, 'shrink-0 text-muted hover:bg-surface-2')}
                      >
                        {aEditar ? <X size={17} /> : <Pencil size={16} />}
                      </button>
                    )}
                  </div>

                  {aEditar && (
                    <div className="animate-slide-up space-y-2 pb-3 pt-1">
                      <input
                        value={rascunho.name ?? ''}
                        onChange={(e) => setRascunho({ ...rascunho, name: e.target.value })}
                        placeholder="Nome"
                        className={CAMPO}
                      />
                      <input
                        type="email"
                        value={rascunho.email ?? ''}
                        onChange={(e) => setRascunho({ ...rascunho, email: e.target.value })}
                        placeholder="E-mail"
                        className={CAMPO}
                      />
                      <select
                        value={rascunho.role ?? 'AGENT'}
                        onChange={(e) => setRascunho({ ...rascunho, role: e.target.value })}
                        className={CAMPO}
                      >
                        <option value="AGENT">Atendente</option>
                        <option value="ADMIN">Administrador</option>
                      </select>
                      <div className="flex items-center gap-2">
                        <KeyRound size={15} className="shrink-0 text-muted" />
                        <input
                          type="password"
                          value={novaSenha}
                          onChange={(e) => setNovaSenha(e.target.value)}
                          placeholder="Nova senha (deixe vazio para manter)"
                          minLength={8}
                          className={CAMPO}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          onClick={() => guardarEdicao(u)}
                          disabled={guardando}
                          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                        >
                          {guardando ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
                          Guardar
                        </button>
                        <button
                          onClick={() => alternarAtivo(u)}
                          disabled={guardando}
                          className="inline-flex h-11 items-center justify-center rounded-lg border border-border px-3 text-sm font-semibold transition hover:bg-surface-2 disabled:opacity-50"
                        >
                          {u.active ? 'Desativar' : 'Reativar'}
                        </button>
                        <button
                          onClick={() => apagar(u)}
                          disabled={guardando}
                          aria-label={`Apagar ${u.name}`}
                          className={cn(BOTAO_TOQUE, 'border border-danger/40 text-danger hover:bg-danger/10 disabled:opacity-50')}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Desativar tira o acesso e mantém o nome no histórico das conversas. Apagar
                        remove a pessoa de vez e as conversas ficam sem autor.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!admin && (
          <p className="px-4 py-3 text-xs leading-relaxed text-muted">
            Só administradores podem gerir contas. Peça a um administrador.
          </p>
        )}
      </div>
    </div>
  );
}
