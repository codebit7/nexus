'use client';

import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, ArrowUpRight, ChevronDown, ChevronRight, X } from 'lucide-react';
import { useWorkspaceSlug } from '@/app/dashboard/workspace-context';
import type { ActivityEntry } from '@/lib/security/activity';

const subscribe = () => () => {};

type Group = {
  key: string;
  entries: ActivityEntry[];
};

function groupedLabel(entry: ActivityEntry, count: number) {
  const labels: Record<string, string> = {
    'Created a task': `Created ${count} tasks`,
    'Updated a task': `Updated ${count} tasks`,
    'Assigned a task': `Assigned ${count} tasks`,
    'Viewed an invoice': `Viewed ${count} invoices`,
    'Viewed a client': `Viewed ${count} clients`,
    'Approved a connection': `Approved ${count} connections`,
    'Revoked a connection': `Revoked ${count} connections`,
    'Changed permissions': `Changed permissions ${count} times`,
  };
  return labels[entry.label] ?? `${entry.label} (${count})`;
}

function resultLabel(outcome: ActivityEntry['outcome']) {
  return outcome === 'success' ? 'Success' : outcome === 'failure' ? 'Failed' : 'Blocked';
}

export function ActivityList({ entries, hasFilters }: { entries: ActivityEntry[]; hasFilters: boolean }) {
  const slug = useWorkspaceSlug();
  const [selected, setSelected] = useState<ActivityEntry | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const triggerRef = useRef<HTMLElement | null>(null);
  const timeZone = useSyncExternalStore(subscribe, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => 'UTC');

  const format = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(value));

  const groups = useMemo(() => {
    const output: Group[] = [];
    for (const entry of entries) {
      const previous = output.at(-1);
      const previousEntry = previous?.entries.at(-1);
      const withinMinute = previousEntry
        && previousEntry.person === entry.person
        && previousEntry.label === entry.label
        && previousEntry.app === entry.app
        && previousEntry.outcome === entry.outcome
        && Math.abs(new Date(previousEntry.createdAt).getTime() - new Date(entry.createdAt).getTime()) <= 60_000;

      if (previous && withinMinute) {
        previous.entries.push(entry);
      } else {
        output.push({ key: `group-${entry.id}`, entries: [entry] });
      }
    }
    return output;
  }, [entries]);

  const dayGroups = useMemo(() => {
    const output = new Map<string, Group[]>();
    for (const group of groups) {
      const first = group.entries[0];
      const date = new Date(first.createdAt);
      const key = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
      output.set(key, [...(output.get(key) ?? []), group]);
    }
    return output;
  }, [groups, timeZone]);

  function openDetails(entry: ActivityEntry, trigger: HTMLElement) {
    triggerRef.current = trigger;
    setSelected(entry);
    setOpen(true);
  }

  function toggleGroup(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function dayHeading(key: string) {
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (left: Date, right: Date) =>
      left.getFullYear() === right.getFullYear()
      && left.getMonth() === right.getMonth()
      && left.getDate() === right.getDate();
    const formatted = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    }).format(date);
    const prefix = sameDay(date, today)
      ? 'Today'
      : sameDay(date, yesterday)
        ? 'Yesterday'
        : formatted;
    const suffix = date.getFullYear() !== today.getFullYear() ? ` ${date.getFullYear()}` : '';
    return prefix === 'Today' || prefix === 'Yesterday'
      ? `${prefix}, ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(date)}`
      : `${prefix}${suffix}`;
  }

  if (entries.length === 0) {
    return (
      <div className="border-y border-[var(--border-subtle)] py-14 text-center">
        <p className="text-[14px] font-medium text-[var(--text-primary)]">
          {hasFilters ? 'No activity matches these filters' : 'No activity yet. Actions by connected apps will appear here.'}
        </p>
        {hasFilters && (
          <Link
            href="?"
            className="mt-4 inline-flex h-9 items-center rounded-md border border-[var(--border-medium)] px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--hover-default)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
          >
            Clear filters
          </Link>
        )}
      </div>
    );
  }

  const grid = 'grid grid-cols-[88px_minmax(120px,1fr)_minmax(180px,1.4fr)_minmax(130px,1fr)_92px] items-center';

  return (
    <>
      <div role="table" aria-label="Workspace activity" className="min-w-0">
        <div role="row" className={`${grid} border-b border-[var(--border-subtle)] pb-2 text-[11px] font-medium text-[var(--text-faint)] max-sm:hidden`}>
          {['Time', 'Person', 'Action', 'App', 'Result'].map((heading) => (
            <div role="columnheader" key={heading}>{heading}</div>
          ))}
        </div>
        {[...dayGroups].map(([key, rows]) => (
          <section key={key} aria-label={dayHeading(key)}>
            <h2 className="border-b border-[var(--border-subtle)] py-3 text-[13px] font-medium text-[var(--text-secondary)]">
              {dayHeading(key)}
            </h2>
            <div role="rowgroup">
              {rows.map((group) => {
                const entry = group.entries[0];
                const count = group.entries.length;
                const isExpanded = expanded.has(group.key);
                const failure = entry.outcome === 'failure';
                const blocked = entry.outcome === 'blocked';

                if (count > 1) {
                  return (
                    <div role="row" key={group.key}>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={`${group.key}-rows`}
                        onClick={() => toggleGroup(group.key)}
                        className={`${grid} min-h-12 w-full border-b border-[var(--border-subtle)] px-0 text-left text-[14px] transition-colors duration-150 hover:bg-[var(--hover-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-ring)] max-sm:grid-cols-[70px_minmax(0,1fr)_80px] max-sm:grid-rows-2 max-sm:gap-x-3 max-sm:py-3`}
                      >
                        <span className="tabular-nums text-[13px] text-[var(--text-muted)] max-sm:col-start-1 max-sm:row-start-1">{format(entry.createdAt, { hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="truncate font-medium text-[var(--text-primary)] max-sm:col-start-2 max-sm:row-start-1">{entry.person}</span>
                        <span className="truncate text-[var(--text-primary)] max-sm:col-start-1 max-sm:row-start-2">{groupedLabel(entry, count)}</span>
                        <span className="truncate text-[var(--text-muted)] max-sm:col-start-2 max-sm:row-start-2">{entry.app}</span>
                        <span className="flex items-center justify-end gap-1 text-[12px] max-sm:col-start-3 max-sm:row-start-1">
                          {failure ? <><AlertCircle size={14} className="text-[var(--danger)]" /><span className="text-[var(--danger)]">Failed</span></> : blocked ? <span className="text-[var(--text-muted)]">Blocked</span> : <span className="sr-only">Success</span>}
                          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </span>
                      </button>
                      {isExpanded && (
                        <div id={`${group.key}-rows`} role="rowgroup" className="border-b border-[var(--border-subtle)] bg-[var(--bg-page)]">
                          {group.entries.map((child) => (
                            <button
                              key={child.id}
                              type="button"
                              onClick={(event) => openDetails(child, event.currentTarget)}
                              className={`${grid} min-h-12 w-full border-t border-[var(--border-subtle)] pl-6 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--hover-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-ring)] max-sm:grid-cols-[70px_minmax(0,1fr)_80px] max-sm:grid-rows-2 max-sm:gap-x-3 max-sm:py-3`}
                            >
                              <span className="tabular-nums text-[var(--text-muted)] max-sm:col-start-1 max-sm:row-start-1">{format(child.createdAt, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                              <span className="truncate text-[var(--text-muted)] max-sm:col-start-2 max-sm:row-start-1">{child.person}</span>
                              <span className="truncate text-[var(--text-primary)] max-sm:col-start-1 max-sm:row-start-2">{child.label}</span>
                              <span className="truncate text-[var(--text-muted)] max-sm:col-start-2 max-sm:row-start-2">{child.app}</span>
                              <span className="flex justify-end max-sm:col-start-3 max-sm:row-start-1">
                                {failure ? <span className="flex items-center gap-1 text-[12px] text-[var(--danger)]"><AlertCircle size={14} />Failed</span> : blocked ? <span className="text-[12px] text-[var(--text-muted)]">Blocked</span> : <span className="sr-only">Success</span>}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div role="row" key={entry.id}>
                    <button
                      type="button"
                      onClick={(event) => openDetails(entry, event.currentTarget)}
                      className={`${grid} min-h-12 w-full border-b border-[var(--border-subtle)] px-0 text-left text-[14px] transition-colors duration-150 hover:bg-[var(--hover-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-ring)] max-sm:grid-cols-[70px_minmax(0,1fr)_80px] max-sm:grid-rows-2 max-sm:gap-x-3 max-sm:py-3`}
                    >
                      <span className="tabular-nums text-[13px] text-[var(--text-muted)] max-sm:col-start-1 max-sm:row-start-1">{format(entry.createdAt, { hour: '2-digit', minute: '2-digit' })}</span>
                      <span className="truncate font-medium text-[var(--text-primary)] max-sm:col-start-2 max-sm:row-start-1">{entry.person}</span>
                      <span className="truncate text-[var(--text-primary)] max-sm:col-start-1 max-sm:row-start-2">{entry.label}</span>
                      <span className="truncate text-[var(--text-muted)] max-sm:col-start-2 max-sm:row-start-2">{entry.app}</span>
                      <span className="flex justify-end max-sm:col-start-3 max-sm:row-start-1">
                        {failure ? <span className="flex items-center gap-1 text-[12px] text-[var(--danger)]"><AlertCircle size={14} />Failed</span> : blocked ? <span className="text-[12px] text-[var(--text-muted)]">Blocked</span> : <span className="sr-only">Success</span>}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:fade-in-0" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              triggerRef.current?.focus();
            }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-[var(--border-default)] bg-[var(--bg-card)] shadow-xl"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
              <Dialog.Title className="text-[15px] font-semibold text-[var(--text-primary)]">Activity details</Dialog.Title>
              <Dialog.Close aria-label="Close" className="rounded-md p-1.5 text-[var(--text-faint)] transition-colors duration-150 hover:bg-[var(--hover-default)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]">
                <X size={16} />
              </Dialog.Close>
            </div>
            {selected && (
              <div className="space-y-5 overflow-y-auto p-5">
                <div className="space-y-2">
                  <p className="text-[15px] font-medium text-[var(--text-primary)]">{selected.label}</p>
                  {selected.outcome === 'failure'
                    ? <p className="flex items-center gap-1 text-[13px] text-[var(--danger)]"><AlertCircle size={14} />Failed</p>
                    : <p className="text-[13px] text-[var(--text-muted)]">{resultLabel(selected.outcome)}</p>}
                </div>
                <dl className="space-y-4 text-[13px]">
                  {[
                    ['Audit ID', String(selected.id)],
                    ['Person', selected.person],
                    ['App', selected.app],
                    ['Action', selected.label],
                    ['Result', resultLabel(selected.outcome)],
                    ['Time', format(selected.createdAt, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      timeZoneName: 'short',
                    })],
                    ['Record', selected.recordPath ?? 'None'],
                  ].map(([term, value]) => (
                    <div key={term}>
                      <dt className="text-[11px] text-[var(--text-faint)]">{term}</dt>
                      <dd className="mt-0.5 break-words text-[var(--text-primary)]">{value}</dd>
                    </div>
                  ))}
                </dl>
                {selected.recordPath && (
                  <Link
                    href={`/${slug || 'dashboard'}/${selected.recordPath}`}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--accent)] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]"
                  >
                    Open related record <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
