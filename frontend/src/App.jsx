import { useCallback, useEffect, useState } from 'react';
import { getMe } from './api';
import { useTheme } from './hooks/useTheme';
import Login from './components/Login';
import Dashboard from './components/dashboard/Dashboard';
import Spinner from './ui/Spinner';

/**
 * Decide entre tela de login e painel. O backend guarda a sessao num cookie
 * HttpOnly, entao o frontend nao tem como ler o token - quem responde se a
 * sessao vale e o /api/me.
 */
export default function App() {
  const [authState, setAuthState] = useState('checking');
  const tema = useTheme();

  const checkSession = useCallback(async () => {
    try {
      const { authenticated } = await getMe();
      setAuthState(authenticated ? 'authed' : 'anon');
    } catch {
      // Servidor fora do ar - mostra o login, que e onde da pra tentar de novo.
      setAuthState('anon');
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  if (authState === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size={28} label="Carregando painel..." />
      </div>
    );
  }

  if (authState === 'anon') {
    return <Login onSuccess={() => setAuthState('authed')} tema={tema} />;
  }

  return <Dashboard onUnauthorized={() => setAuthState('anon')} tema={tema} />;
}
