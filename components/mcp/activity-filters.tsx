'use client';

import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AppWindow, CalendarDays, Loader2, SlidersHorizontal, UserRound } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { OUTCOMES, RANGES, type ActivityFilters as Filters } from '@/lib/security/activity';

const ALL = 'all';
type Option = [value: string, label: string];

export function ActivityFilters({ filters, apps, people, count, hasFilters }: {
  filters: Filters;
  apps: { clientId: string; name: string }[];
  people: { id: string; name: string }[];
  count: number;
  hasFilters: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function apply(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value === ALL) next.delete(name);
    else next.set(name, value);
    next.delete('page');
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  function clear() {
    startTransition(() => router.replace(pathname, { scroll: false }));
  }

  const icons = {
    days: CalendarDays,
    app: AppWindow,
    person: UserRound,
    result: SlidersHorizontal,
  };

  const menu = (name: string, label: string, value: string, options: Option[]) => {
    const Icon = icons[name as keyof typeof icons];
    return (
    <div className="min-w-0">
      <Select value={value} onValueChange={(next) => apply(name, next)}>
        <SelectTrigger
          aria-label={label}
          className="h-9 w-full gap-2 rounded-md border-[var(--border-medium)] bg-[var(--bg-card)] px-3 text-[13px] font-normal text-[var(--text-primary)] shadow-none transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--hover-subtle)] focus-visible:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 sm:w-auto"
        >
          <Icon aria-hidden="true" size={14} className="shrink-0 text-[var(--text-faint)]" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          align="start"
          className="min-w-[var(--radix-select-trigger-width)] border-[var(--border-medium)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-md)]"
        >
          {options.map(([key, text]) => (
            <SelectItem
              key={key}
              value={key}
              className="rounded-sm py-2 text-[13px] focus:bg-[var(--hover-default)] focus:text-[var(--text-primary)] data-[highlighted]:bg-[var(--hover-default)] data-[highlighted]:text-[var(--text-primary)]"
            >
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
    );
  };

  return (
    <section aria-label="Activity filters" className="mb-5 border-b border-[var(--border-subtle)] pb-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {menu('days', 'Date', filters.days, Object.entries(RANGES))}
        {menu('app', 'App', filters.app ?? ALL, [[ALL, 'All apps'], ...apps.map((app): Option => [app.clientId, app.name])])}
        {people.length > 0 && menu('person', 'Person', filters.person ?? ALL,
          [[ALL, 'All people'], ...people.map((person): Option => [person.id, person.name])])}
        {menu('result', 'Result', filters.result ?? ALL, [[ALL, 'All results'], ...Object.entries(OUTCOMES)])}
        {pending && <Loader2 size={16} role="status" aria-label="Loading" className="animate-spin text-[var(--text-faint)]" />}
        <div className="flex min-h-9 items-center gap-3 sm:ml-auto">
          <span className="whitespace-nowrap text-[13px] tabular-nums text-[var(--text-muted)]">
            {count} {count === 1 ? 'event' : 'events'}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clear}
              className="whitespace-nowrap text-[13px] font-medium text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
