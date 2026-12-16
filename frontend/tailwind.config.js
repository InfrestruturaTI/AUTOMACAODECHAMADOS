/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  // 'class' em vez de 'media' pra existir o botao de tema no header - o
  // ThemeToggle escreve a classe no <html> e o 'system' volta a seguir o SO.
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter var', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        // Fundo do modo escuro: azul-ardosia bem fundo, mais quente que o
        // slate-950 puro - o painel fica horas aberto na TV da operacao.
        night: {
          800: '#161b2e',
          900: '#10131f',
          950: '#0a0c14',
        },
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 12px 32px -16px rgb(15 23 42 / 0.18)',
        'card-hover': '0 1px 2px 0 rgb(15 23 42 / 0.06), 0 20px 44px -18px rgb(15 23 42 / 0.28)',
        glow: '0 10px 32px -12px rgb(99 102 241 / 0.55)',
        'glow-emerald': '0 10px 32px -12px rgb(16 185 129 / 0.55)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        // Linha nova chegando pelo SSE: um flash curto de destaque.
        highlight: {
          '0%': { backgroundColor: 'rgb(99 102 241 / 0.16)' },
          '100%': { backgroundColor: 'transparent' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        'fade-in': 'fade-in .25s ease-out both',
        'slide-up': 'slide-up .3s cubic-bezier(.22,1,.36,1) both',
        'scale-in': 'scale-in .18s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 1.6s infinite',
        highlight: 'highlight 1.8s ease-out both',
        float: 'float 4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
