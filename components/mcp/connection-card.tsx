'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ChevronDown, Clock, Globe, Loader2, Plug, Trash2 } from 'lucide-react';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { PermissionScopes, permissionDetails } from '@/components/mcp/permission-scopes';
import { PermissionToggle } from '@/components/mcp/permission-toggle';
import { revokeConnectionAction, updatePermissionsAction } from '@/app/dashboard/settings/integrations/mcp/actions';
import type { McpConnection } from '@/lib/oauth/connections';

export type ConnectionView = McpConnection & { lastUsed: string | null };

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const button = 'flex h-9 items-center gap-2 rounded-lg px-3 text-[12px] font-medium transition-[color,background-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';

export function ConnectionCard({ connection }: { connection: ConnectionView }) {
  const confirm = useConfirm();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(connection.scopes);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const connected = connection.status === 'connected';
  const changed = [...draft].sort().join() !== [...connection.scopes].sort().join();
  const panelId = `permissions-${connection.clientId}`;

  function toggleEditor() {
    setDraft(connection.scopes);
    setError(null);
    setOpen(!open);
  }

  function save() {
    startSaving(async () => {
      try {
        const result = await updatePermissionsAction(connection.clientId, draft);
        setError(result.error);
        if (!result.error) setOpen(false);
        router.refresh();
      } catch {
        setError('Permissions could not be saved. Try again.');
      }
    });
  }

  function revoke() {
    void confirm({
      title: `${connected ? 'Revoke' : 'Remove'} ${connection.clientName}?`,
      description: 'It loses access to Nexus and must ask for your approval to connect again.',
      confirmLabel: connected ? 'Revoke' : 'Remove',
      variant: 'destructive',
      onConfirm: async () => {
        const result = await revokeConnectionAction(connection.clientId);
        router.refresh();
        if (result.error) throw new Error(result.error);
      },
    });
  }

  return (
    <li className="animate-page-in rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-sm)]">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--tint-accent)]">
          <Plug className="h-4 w-4 text-[var(--accent-text)]" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="min-w-0 break-words text-[14px] font-semibold text-[var(--text-primary)]">{connection.clientName}</h3>
            <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
              {connected
                ? <span className="h-2 w-2 rounded-full bg-[var(--status-done,#26c97f)]" />
                : <AlertTriangle size={13} className="text-[var(--priority-high)]" />}
              {connected ? 'Connected' : 'Not fully connected'}
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--text-faint)]">
            {connection.redirectHost && (
              <span className="flex min-w-0 items-center gap-1.5 break-all">
                <Globe size={12} /> Signs in via {connection.redirectHost}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Clock size={12} />
              {connection.approvedAt && `Approved ${dateFormat.format(new Date(connection.approvedAt))} · `}
              {connection.lastUsed ? `Used ${connection.lastUsed}` : 'No use recorded'}
            </span>
          </div>
          <PermissionScopes scopes={connection.scopes} />
          {!connected && (
            <p className="text-[12px] text-[var(--text-muted)]">
              Setup did not finish, or removal was interrupted. Remove it, then connect again.
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {connected && (
          <button type="button" onClick={toggleEditor} disabled={saving} aria-expanded={open} aria-controls={panelId}
            className={`${button} text-[var(--text-muted)] hover:bg-[var(--hover-default)] hover:text-[var(--text-primary)]`}>
            Edit permissions
            <ChevronDown size={14} className={`transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
        <button type="button" onClick={revoke} disabled={saving}
          className={`${button} border border-[var(--tint-red-border)] text-[var(--priority-urgent)] hover:bg-[var(--tint-red)]`}>
          <Trash2 size={14} />
          {connected ? 'Revoke' : 'Remove'}
        </button>
      </div>

      <div
        id={panelId}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          <div className="mt-4 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
            {Object.entries(permissionDetails).map(([scope, { icon, label }]) => (
              <PermissionToggle
                key={scope}
                icon={icon}
                label={label}
                checked={scope === 'mcp:read' || draft.includes(scope)}
                disabled={scope === 'mcp:read' || saving}
                onChange={(on) => setDraft(on ? [...draft, scope] : draft.filter((item) => item !== scope))}
              />
            ))}
          </div>
          {error && <p role="alert" className="mt-2 text-[12px] text-[var(--priority-urgent)]">{error}</p>}
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[11.5px] text-[var(--text-faint)]">Reconnect the app if its tool list does not update.</p>
            <button type="button" onClick={save} disabled={!changed || saving}
              className={`${button} shrink-0 bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]`}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              Save changes
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
