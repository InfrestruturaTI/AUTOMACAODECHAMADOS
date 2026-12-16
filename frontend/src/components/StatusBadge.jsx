import { CheckCircle2, AlertTriangle, HelpCircle, EyeOff, PowerOff, MapPinOff } from 'lucide-react';
import Badge from '../ui/Badge';

const STATUS_MAP = {
  processed: { label: 'Concluído', emoji: '✅', icon: CheckCircle2, tone: 'emerald' },
  error: { label: 'Erro', emoji: '🚨', icon: AlertTriangle, tone: 'red' },
  no_match: { label: 'Não reconhecida', emoji: '🤔', icon: HelpCircle, tone: 'slate' },
  no_mention: { label: 'Sem menção', emoji: '🙈', icon: EyeOff, tone: 'slate' },
  disabled: { label: 'Sistema desativado', emoji: '🔌', icon: PowerOff, tone: 'amber' },
  no_store_mapping: { label: 'Loja não mapeada', emoji: '📍', icon: MapPinOff, tone: 'amber' },
};

export default function StatusBadge({ status }) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.no_match;
  return (
    <Badge tone={cfg.tone} icon={cfg.icon} title={cfg.label}>
      {cfg.label}
    </Badge>
  );
}

/** So o emoji - usado na versao mobile, onde o rotulo inteiro nao cabe. */
export function statusEmoji(status) {
  return (STATUS_MAP[status] ?? STATUS_MAP.no_match).emoji;
}
