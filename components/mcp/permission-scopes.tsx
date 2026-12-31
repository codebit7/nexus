import { Eye, ListTodo, Sparkles } from 'lucide-react';

export const permissionDetails = {
  'mcp:read': { icon: Eye, badge: 'Read', label: 'Read the workspace data you can see' },
  'mcp:tasks:write': { icon: ListTodo, badge: 'Edit tasks', label: 'Create, change and assign tasks' },
  'mcp:notes:write': { icon: Sparkles, badge: 'AI extraction', label: 'Extract tasks from meeting text (saves drafts)' },
};

export function PermissionScopes({ scopes }: { scopes: string[] }) {
  const granted = Object.entries(permissionDetails).filter(([scope]) => scopes.includes(scope));
  if (granted.length === 0) {
    return <p className="text-[12px] text-[var(--text-faint)]">No access to Nexus data.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Permissions">
      {granted.map(([scope, { icon: Icon, badge }]) => (
        <li
          key={scope}
          className={`flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] font-medium ${scope === 'mcp:read'
            ? 'border-[var(--accent-border)] bg-[var(--tint-accent)] text-[var(--accent-text)]'
            : 'border-[var(--border-default)] text-[var(--priority-high)]'}`}
        >
          <Icon size={12} />
          {badge}
        </li>
      ))}
    </ul>
  );
}
