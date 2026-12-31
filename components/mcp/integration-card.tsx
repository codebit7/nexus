'use client';

import Link from 'next/link';
import { ChevronRight, Plug } from 'lucide-react';
import { useWorkspaceSlug } from '@/app/dashboard/workspace-context';

export function IntegrationCard() {
  const slug = useWorkspaceSlug();

  return (
    <Link
      href={`/${slug || 'dashboard'}/settings/integrations/mcp`}
      className="group mt-5 flex min-h-[76px] items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-5 shadow-[var(--shadow-sm)] transition-colors duration-150 hover:bg-[var(--hover-default)] sm:px-6 lg:mt-6"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--tint-accent)]">
        <Plug className="h-4 w-4 text-[var(--accent-text)]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-[var(--text-primary)]">MCP connections</span>
        <span className="mt-0.5 block text-[12px] text-[var(--text-faint)]">Connect AI tools and manage their permissions</span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-[var(--text-faint)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}
