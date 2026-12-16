import { useCallback, useEffect, useState } from 'react';
import { api, configurar, UnauthorizedError } from '../api/client';
import { gravarConfig, lerConfig, limparSessao } from '../lib/storage'; /**
 * Sessao da extensao. O token fica no chrome.storage e e revalidado contra
 * /api/auth/me a cada abertura do painel - um JWT guardado nao prova que a
 * API continua a aceita-lo (o segredo pode ter mudado, o usuario apagado).
 */
export function useAuth() {
  const [estado, setEstado] = useState('carregando');
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState(null);

  const carregar = useCallback(async () => {
    const cfg = await lerConfig();
    setConfig(cfg);
    configurar({ baseUrl: cfg.apiBaseUrl, token: cfg.token });

    if (!cfg.token) {
      setEstado('anon');
      return;
    }

    try {
      const { user: u } = await api.me();
      setUser(u);
      setEstado('autenticado');
    } catch (err) {
      if (err instanceof UnauthorizedError) await limparSessao();
      setEstado('anon');
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const login = useCallback(async (email, password) => {
    const { token, user: u } = await api.login(email, password);
    await gravarConfig({ token });
    configurar({ token });
    // O socket liga a partir de `config.token` - sem isto a ligacao em tempo
    // real so apareceria na proxima abertura do painel.
    setConfig((c) => ({ ...c, token }));
    setUser(u);
    setEstado('autenticado');
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    await limparSessao();
    configurar({ token: null });
    setConfig((c) => ({ ...c, token: null }));
    setUser(null);
    setEstado('anon');
  }, []);

  /** Mudar o endereco invalida a sessao: o token e de outra instalacao. */
  const definirApiBaseUrl = useCallback(async (apiBaseUrl) => {
    await gravarConfig({ apiBaseUrl });
    await limparSessao();
    configurar({ baseUrl: apiBaseUrl, token: null });
    setUser(null);
    setEstado('anon');
    setConfig((c) => ({ ...c, apiBaseUrl, token: null }));
  }, []);

  const definirNotificacoes = useCallback(async (notificacoes) => {
    await gravarConfig({ notificacoes });
    setConfig((c) => ({ ...c, notificacoes }));
  }, []);

  // Chamado quando qualquer pedido devolve 401 com o painel ja aberto.
  const expirou = useCallback(async () => {
    await limparSessao();
    configurar({ token: null });
    setConfig((c) => ({ ...c, token: null }));
    setUser(null);
    setEstado('anon');
  }, []);

  return { estado, user, config, login, logout, expirou, definirApiBaseUrl, definirNotificacoes };
}
