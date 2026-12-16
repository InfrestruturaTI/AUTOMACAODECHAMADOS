import { Wrench, Pause, Play } from 'lucide-react';
import Badge from '../ui/Badge';

const TYPE_MAP = {
  SUPORTE: { label: 'Suporte', emoji: '🔧', icon: Wrench, tone: 'blue' },
  PAUSA_MATERIAL: { label: 'Pausa', emoji: '⏸️', icon: Pause, tone: 'orange' },
  DESPAUSA_MATERIAL: { label: 'Despausa', emoji: '▶️', icon: Play, tone: 'teal' },
};

export default function TypeBadge({ type }) {
  if (!type) return <span className="text-xs text-slate-300 dark:text-slate-600">—</span>;

  const cfg = TYPE_MAP[type] ?? { label: type, icon: Wrench, tone: 'slate' };
  return (
    <Badge tone={cfg.tone} icon={cfg.icon}>
      {cfg.label}
    </Badge>
  );
}

export function typeEmoji(type) {
  return TYPE_MAP[type]?.emoji ?? '💬';
}
