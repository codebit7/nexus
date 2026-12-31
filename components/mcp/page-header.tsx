'use client';

import Link from 'next/link';
import { ArrowLeft, Plug } from 'lucide-react';
import { useWorkspaceSlug } from '@/app/dashboard/workspace-context';

export function McpPageHeader() {
  const slug = useWorkspaceSlug();

  return (
    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-8">
      <Link
        href={`/${slug || 'dashboard'}/settings`}
        aria-label="Back to settings"
        className="rounded-md p-1.5 text-[var(--text-faint)] transition-colors duration-150 hover:bg-[var(--hover-default)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft size={16} />
      </Link>
      <Plug size={16} className="text-[var(--text-faint)]" />
      <h1 className="text-[15px] font-medium tracking-tight text-[var(--text-primary)]">MCP connections</h1>
    </div>
  );
}
