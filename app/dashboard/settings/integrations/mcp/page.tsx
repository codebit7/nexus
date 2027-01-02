import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConnectedClients } from '@/components/mcp/connected-clients';
import { McpPageHeader, ViewActivityLink } from '@/components/mcp/page-header';
import { SetupGuide } from '@/components/mcp/setup-guide';
import { connectionOwner, listConnections, relativeTime } from '@/lib/oauth/connections';
import { getRequestSession } from '@/lib/db/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export const metadata: Metadata = { title: 'MCP connections' };
export const dynamic = 'force-dynamic';

export default async function McpIntegrationPage() {
  const owner = connectionOwner(await getRequestSession());
  if (!owner) redirect('/login');

  const supabase = await createSupabaseServerClient();
  const result = await listConnections(owner, supabase.auth.oauth).catch(() => null);
  const site = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  const endpoint = site ? `${new URL(site).origin}/api/mcp` : '/api/mcp';
  const connections = result?.connections.map((connection) => ({
    ...connection,
    lastUsed: relativeTime(connection.lastUsedAt),
  })) ?? null;

  return (
    <div className="flex h-full flex-col bg-[var(--bg-page)]">
      <McpPageHeader />
      <div className="flex-1 overflow-y-auto">
        <div className="animate-page-in mx-auto w-full max-w-[880px] space-y-5 p-4 sm:p-6 lg:space-y-6 lg:p-8">
          <ViewActivityLink />
          <SetupGuide endpoint={endpoint} />
          <ConnectedClients connections={connections} complete={result?.complete ?? false} />
        </div>
      </div>
    </div>
  );
}
