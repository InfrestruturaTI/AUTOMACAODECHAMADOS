import { Loader2 } from 'lucide-react';
import { cn } from '../lib/cn';

export default function Spinner({ size = 24, className, label }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 text-slate-400', className)}>
      <Loader2 size={size} className="animate-spin text-brand-500" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}
