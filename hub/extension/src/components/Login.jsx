import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  MessagesSquare,
  Settings,
} from 'lucide-react';
export default function Login({ onLogin, apiBaseUrl, onAbrirDefinicoes }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);

  async function submeter(e) {
    e.preventDefault();
    if (enviando) return;

    setEnviando(true);
    setErro(null);
    try {
      await onLogin(email, password);
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex h-full flex-col justify-center px-6">
      <form onSubmit={submeter} className="animate-slide-up">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-accent shadow-pop">
            <MessagesSquare size={26} />
          </div>
          <h1 className="mt-4 text-lg font-black tracking-tight">Atendimento Caju</h1>
          <p className="mt-1 text-xs text-muted">Entre com a sua conta de atendente</p>
        </div>

        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-muted">
          E-mail
        </label>
        <div className="relative mb-3">
          <Mail
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-base outline-none transition focus:border-accent"
          />
        </div>

        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-muted">
          Senha
        </label>
        <div className="relative">
          <Lock
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-base outline-none transition focus:border-accent"
          />
        </div>

        {erro && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            <AlertTriangle size={14} className="mt-px shrink-0" />
            {erro}
          </div>
        )}

        <button
          type="submit"
          disabled={enviando || !email || !password}
          className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent shadow-pop transition hover:brightness-110 disabled:opacity-50"
        >
          {enviando ? <Loader2 size={16} className="animate-spin" /> : null}
          {enviando ? 'Entrando...' : 'Entrar'}
          {!enviando && <ArrowRight size={16} />}
        </button>

        <button
          type="button"
          onClick={onAbrirDefinicoes}
          className="mt-4 flex w-full items-center justify-center gap-1.5 text-[11px] text-muted transition hover:text-accent"
        >
          <Settings size={12} />
          API: {apiBaseUrl}
        </button>
      </form>
    </div>
  );
}
