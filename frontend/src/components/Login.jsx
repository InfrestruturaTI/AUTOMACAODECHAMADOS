import { useState } from 'react';
import { Ticket, AlertTriangle, Lock, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { login } from '../api';
import Button from '../ui/Button';
import ThemeToggle from './dashboard/ThemeToggle';

export default function Login({ onSuccess, tema }) {
  const [password, setPassword] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await login(password);
      if (result.ok) {
        setPassword('');
        onSuccess();
        return;
      }
      setErrorMsg(result.error);
    } catch {
      setErrorMsg('Não foi possível falar com o servidor');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-10">
      {tema && (
        <div className="fixed right-5 top-5">
          <ThemeToggle modo={tema.modo} onAlternar={tema.alternar} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="surface w-full max-w-sm animate-scale-in p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-glow">
            <Ticket size={26} />
          </div>
          <h1 className="mt-4 bg-gradient-to-r from-slate-900 to-slate-600 bg-clip-text text-xl font-black tracking-tight text-transparent dark:from-white dark:to-slate-400">
            Painel de Chamados
          </h1>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            🔒 Acesso restrito ao time de TI
          </p>
        </div>

        <label
          htmlFor="senha"
          className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Senha
        </label>
        <div className="relative">
          <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            id="senha"
            type={mostrarSenha ? 'text' : 'password'}
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-9 pr-10 text-sm outline-none transition focus:border-brand-400 focus:bg-white dark:border-white/10 dark:bg-white/[.04] dark:focus:bg-white/[.08]"
          />
          <button
            type="button"
            onClick={() => setMostrarSenha((v) => !v)}
            aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-900/[.06] hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            {mostrarSenha ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 flex animate-slide-up items-center gap-2 rounded-xl border border-red-300/60 bg-red-50/80 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400">
            <AlertTriangle size={14} className="shrink-0" />
            {errorMsg}
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          iconRight={ArrowRight}
          disabled={password.length === 0}
          className="mt-5 w-full justify-center"
        >
          {submitting ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>
    </div>
  );
}
