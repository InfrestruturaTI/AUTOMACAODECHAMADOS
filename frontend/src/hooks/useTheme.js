import { useCallback, useEffect, useState } from 'react';

const CHAVE = 'painel:tema';
const MODOS = ['light', 'dark', 'system'];

function lerPreferencia() {
  try {
    const salvo = localStorage.getItem(CHAVE);
    return MODOS.includes(salvo) ? salvo : 'system';
  } catch {
    // Modo anonimo / storage bloqueado: segue o SO.
    return 'system';
  }
}

function aplicar(modo) {
  const escuro =
    modo === 'dark' ||
    (modo === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', escuro);
  return escuro;
}

/**
 * Tema em 3 estados (claro / escuro / sistema). O Tailwind esta em
 * `darkMode: 'class'`, entao quem decide a aparencia e a classe no <html> -
 * este hook e a unica coisa que escreve nela.
 */
export function useTheme() {
  const [modo, setModo] = useState(lerPreferencia);
  const [escuro, setEscuro] = useState(() => aplicar(lerPreferencia()));

  useEffect(() => {
    setEscuro(aplicar(modo));
    try {
      localStorage.setItem(CHAVE, modo);
    } catch {
      // Sem storage a escolha vale so pra sessao atual - tudo bem.
    }
  }, [modo]);

  // Em 'system' o usuario pode trocar o tema do SO com o painel aberto.
  useEffect(() => {
    if (modo !== 'system') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setEscuro(aplicar('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [modo]);

  const alternar = useCallback(() => {
    setModo((atual) => MODOS[(MODOS.indexOf(atual) + 1) % MODOS.length]);
  }, []);

  return { modo, escuro, setModo, alternar };
}
