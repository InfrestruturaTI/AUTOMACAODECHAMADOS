/**
 * O tema aponta para as variáveis CSS de src/index.css, que por sua vez vêm
 * de design/tokens.json. Assim os componentes escrevem `bg-surface` e
 * `text-muted` - papéis, nunca cores - e o modo escuro troca sozinho, sem
 * um único `dark:` espalhado pelo JSX.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        border: 'var(--border)',
        'border-input': 'var(--border-input)',
        text: 'var(--text)',
        muted: 'var(--text-muted)',
        accent: 'var(--accent)',
        'accent-soft': 'var(--accent-soft)',
        'on-accent': 'var(--on-accent)',
        danger: 'var(--danger)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        'read-receipt': 'var(--read-receipt)',
        rail: 'var(--rail)',
        'chat-bar': 'var(--chat-bar)',
        'chat-bg': 'var(--chat-bg)',
        'bubble-in': 'var(--bubble-in)',
        'bubble-out': 'var(--bubble-out)',
        'bubble-out-text': 'var(--bubble-out-text)',
      },
      borderColor: { DEFAULT: 'var(--border)' },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },
      backgroundImage: { caju: 'var(--grad-caju)' },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
        accent: 'var(--shadow-accent)',
      },
      // Só tamanho e entrelinha. O peso NÃO entra aqui: a escala do Tailwind
      // aceita peso embutido, e com ele todo `text-xs` saía a negrito - 23
      // legendas e horas ficaram pesadas sem ninguém ter pedido. Peso é
      // decisão de cada sítio, via `font-medium`/`font-semibold`.
      // Escala do design. Só tamanho e entrelinha - o peso é decisão de
      // cada sítio, senão todo `text-xs` sai a negrito.
      fontSize: {
        '2xs': ['10.5px', { lineHeight: '14px' }],
        xs: ['11.5px', { lineHeight: '16px' }],
        sm: ['13px', { lineHeight: '18px' }],
        base: ['14.5px', { lineHeight: '21px' }],
        lg: ['16px', { lineHeight: '22px' }],
        xl: ['22px', { lineHeight: '28px' }],
      },
      fontFamily: {
        sans: ['Archivo', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      transitionTimingFunction: { DEFAULT: 'var(--ease)' },
      transitionDuration: { DEFAULT: 'var(--motion-base)' },
      keyframes: {
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        // Balão entra pelo lado de quem falou, como no WhatsApp.
        'bubble-in': {
          from: { opacity: '0', transform: 'translateY(8px) scale(.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'pop-in': {
          from: { opacity: '0', transform: 'scale(.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        // Brilho que atravessa os blocos cinzentos enquanto carrega.
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'slide-up': 'slide-up var(--motion-base) var(--ease) both',
        'fade-in': 'fade-in var(--motion-fast) ease-out both',
        'bubble-in': 'bubble-in var(--motion-base) var(--ease) both',
        'pop-in': 'pop-in var(--motion-fast) var(--ease) both',
        shimmer: 'shimmer 1.4s infinite',
      },
    },
  },
  plugins: [],
};
