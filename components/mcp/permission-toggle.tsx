'use client';

import type { LucideIcon } from 'lucide-react';

export function PermissionToggle({ icon: Icon, label, checked, disabled, onChange }: {
  icon: LucideIcon;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--text-primary)]">
        <Icon size={15} className="shrink-0 text-[var(--text-faint)]" />
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={`group relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-default)]'}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-[var(--shadow-sm)] transition-[transform,width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-enabled:group-active:w-[18px] motion-reduce:transition-none ${checked ? 'translate-x-4 group-enabled:group-active:translate-x-3.5' : 'translate-x-0'}`}
        />
      </button>
    </div>
  );
}
