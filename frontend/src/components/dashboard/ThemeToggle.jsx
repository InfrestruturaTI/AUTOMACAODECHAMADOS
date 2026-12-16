import { Sun, Moon, MonitorSmartphone } from 'lucide-react';
import { cn } from '../../lib/cn';

const ROTULOS = {
  light: { icone: Sun, texto: 'Tema claro' },
  dark: { icone: Moon, texto: 'Tema escuro' },
  system: { icone: MonitorSmartphone, texto: 'Tema do sistema' },
};

/** Cicla claro -> escuro -> sistema. Um clique, sem menu. */
export default function ThemeToggle({ modo, onAlternar }) {
  const { icone: Icon, texto } = ROTULOS[modo] ?? ROTULOS.system;

  return (
    <button
      onClick={onAlternar}
      title={`${texto} (clique para trocar)`}
      aria-label={texto}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-300',
        'border border-slate-200/80 bg-white/70 text-slate-500 hover:rotate-12 hover:text-brand-600',
        'dark:border-white/10 dark:bg-white/[.04] dark:text-slate-400 dark:hover:text-brand-300'
      )}
    >
      <Icon size={16} />
    </button>
  );
}
