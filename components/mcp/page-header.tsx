'use client';

import Link from 'next/link';
import { Activity, ArrowLeft, Plug } from 'lucide-react';
import { useWorkspaceSlug } from '@/app/dashboard/workspace-context';

export function McpPageHeader({
  title = 'MCP connections',
  backPath = 'settings',
}: {
  title?: string;
  backPath?: string;
}) {
  const slug = useWorkspaceSlug();

  return (
    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-8">
      <Link
        href={`/${slug || 'dashboard'}/${backPath}`}
        aria-label="Back"
        className="rounded-md p-1.5 text-[var(--text-faint)] transition-colors duration-150 hover:bg-[var(--hover-default)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
      >
        <ArrowLeft size={16} />
      </Link>
      <Plug size={16} className="text-[var(--text-faint)]" />
      <h1 className="text-[15px] font-medium tracking-tight text-[var(--text-primary)]">{title}</h1>
    </div>
  );
}

export function ActivityPageHeader() {
  const slug = useWorkspaceSlug();

  return (
    <header className="mb-6">
      <Link
        href={`/${slug || 'dashboard'}/settings/integrations/mcp`}
        aria-label="Back to MCP connections"
        className="mb-4 inline-flex h-8 items-center gap-2 rounded-md text-[13px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
      >
        <ArrowLeft size={15} /> MCP connections
      </Link>
      <h1 className="text-[24px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]">Activity</h1>
      <p className="mt-1 text-[14px] text-[var(--text-muted)]">What connected apps did in your workspace</p>
    </header>
  );
}

export function ViewActivityLink() {
  const slug = useWorkspaceSlug();

  return (
    <div className="flex justify-end">
      <Link
        href={`/${slug || 'dashboard'}/settings/integrations/mcp/activity`}
        className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--hover-default)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] active:scale-[0.99]"
      >
        <Activity size={14} /> View activity
      </Link>
    </div>
  );
}
