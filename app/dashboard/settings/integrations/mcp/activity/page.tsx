import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ActivityFilters } from '@/components/mcp/activity-filters';
import { ActivityList } from '@/components/mcp/activity-list';
import { ActivityPageHeader } from '@/components/mcp/page-header';
import { connectionOwner } from '@/lib/oauth/connections';
import { PAGE_SIZE, loadActivity, parseFilters } from '@/lib/security/activity';
import { getRequestSession } from '@/lib/db/session';

export const metadata: Metadata = { title: 'MCP activity' };
export const dynamic = 'force-dynamic';

const pager = 'flex h-9 items-center gap-1 rounded-md border border-[var(--border-medium)] bg-[var(--bg-card)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--hover-default)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] active:scale-[0.99]';

export default async function McpActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getRequestSession();
  const owner = connectionOwner(session);
  if (!owner) redirect('/login');
  const viewer = { ...owner, isAdmin: session.member?.user_role === 'admin' };

  const filters = parseFilters(await searchParams);
  const result = await loadActivity(viewer, filters).catch(() => null);
  const pages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));
  const href = (page: number) => {
    const query = new URLSearchParams({ days: filters.days, page: String(page) });
    for (const key of ['app', 'person', 'result'] as const) {
      if (filters[key]) query.set(key, filters[key]);
    }
    return `?${query}`;
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-page)]">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <ActivityPageHeader />
          {!result ? (
            <div role="alert" className="border-y border-[var(--border-subtle)] py-12 text-center">
              <p className="text-[14px] font-medium text-[var(--text-primary)]">Activity could not be loaded</p>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">The workspace activity request failed.</p>
              <Link href={href(filters.page)} className="mt-4 inline-flex h-9 items-center rounded-md border border-[var(--border-medium)] px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--hover-default)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]">
                Try again
              </Link>
            </div>
          ) : (
            <>
              <ActivityFilters
                filters={filters}
                apps={result.apps}
                people={result.people}
                count={result.total}
                hasFilters={Boolean(filters.app || filters.person || filters.result || filters.days !== '7')}
              />
              <ActivityList entries={result.entries} hasFilters={Boolean(filters.app || filters.person || filters.result || filters.days !== '7')} />
              {(result.total > PAGE_SIZE || filters.page > 1) && (
                <nav aria-label="Pages" className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-[var(--text-faint)]">
                    Page {filters.page} of {Math.max(pages, filters.page)}
                  </span>
                  <span className="flex gap-2">
                    {filters.page > 1 && <Link href={href(filters.page - 1)} className={pager}><ChevronLeft size={14} /> Newer</Link>}
                    {filters.page < pages && <Link href={href(filters.page + 1)} className={pager}>Older <ChevronRight size={14} /></Link>}
                  </span>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
