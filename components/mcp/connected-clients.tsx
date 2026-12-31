import { Plug } from 'lucide-react';
import { ConnectionCard, type ConnectionView } from '@/components/mcp/connection-card';

const panel = 'rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-6 text-center';

export function ConnectedClients({ connections, complete }: { connections: ConnectionView[] | null; complete: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Connected apps</h2>
      {!connections ? (
        <p role="alert" className={`${panel} text-[13px] text-[var(--priority-urgent)]`}>
          Connections could not be loaded. Reload the page to try again.
        </p>
      ) : (
        <>
          {!complete && (
            <p role="status" className="text-[12px] text-[var(--priority-high)]">
              Sign-in records could not be checked, so this list may be incomplete.
            </p>
          )}
          {connections.length === 0 ? (
            <div className={panel}>
              <Plug className="mx-auto h-5 w-5 text-[var(--text-faint)]" />
              <p className="mt-2 text-[13px] font-medium text-[var(--text-primary)]">No apps connected yet</p>
              <p className="mt-1 text-[12px] text-[var(--text-faint)]">Copy the server address and follow the steps to add one.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {connections.map((connection) => <ConnectionCard key={connection.clientId} connection={connection} />)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
