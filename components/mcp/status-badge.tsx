import { Ban, CheckCircle2, XCircle } from 'lucide-react';
import { OUTCOMES, type Outcome } from '@/lib/security/activity';

const styles = {
  success: { icon: CheckCircle2, className: 'text-[var(--status-done)]' },
  failure: { icon: XCircle, className: 'text-[var(--priority-urgent)]' },
  blocked: { icon: Ban, className: 'text-[var(--priority-high)]' },
};

export function StatusBadge({ outcome }: { outcome: Outcome }) {
  const { icon: Icon, className } = styles[outcome];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-current/25 px-2 py-0.5 text-[11.5px] font-medium ${className}`}>
      <Icon size={12} />
      {OUTCOMES[outcome]}
    </span>
  );
}
