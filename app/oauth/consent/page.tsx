import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { loadConsent, scopeDescriptions } from '@/lib/oauth/consent';
import { decideAuthorizationAction } from './actions';
import { getMembership } from './membership';
import { optionalScopes } from '@/lib/oauth/scopes';

export const dynamic = 'force-dynamic';

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border p-6 space-y-4 text-sm">{children}</div>
    </main>
  );
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string }>;
}) {
  const { authorization_id: authorizationId } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return (
      <Card>
        <h1 className="text-lg font-semibold">Sign in to continue</h1>
        <p><a className="underline" href="/login" target="_blank">Sign in to Nexus</a> in a new tab, then reload this page.</p>
      </Card>
    );
  }

  const state = await loadConsent(supabase.auth.oauth, authorizationId);
  if (state.kind === 'redirect') redirect(state.url);
  const membership = await getMembership(user.id);

  if (state.kind === 'error' || !membership) {
    return (
      <Card>
        <p>{state.kind === 'error' ? state.message : 'This account does not belong to a Nexus workspace.'}</p>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="text-lg font-semibold">Allow {state.clientName} to use Nexus?</h1>
      <p>Signed in as {user.email} in <strong>{membership.organisation}</strong> ({membership.role}).</p>
          <p>It can always read the workspace data you can see. Choose what else to allow.</p>
      <ul className="list-disc pl-5">
        {state.scopes.map((scope) => <li key={scope}>{scopeDescriptions[scope] ?? scope}</li>)}
      </ul>
      <p className="break-all">You will be sent to: <code>{state.redirectUri}</code></p>
      <p>Only approve if you started this connection and recognise that address.</p>
      <form action={decideAuthorizationAction} className="flex flex-wrap gap-3">        <input type="hidden" name="authorization_id" value={authorizationId} />
                {optionalScopes.map(({ scope, label }) => (
          <label key={scope} className="flex w-full items-center gap-2">
            <input type="checkbox" name="mcp_scope" value={scope} />
            {label}
          </label>
        ))}
        <button className="rounded-lg border px-4 py-2" name="decision" value="deny">Deny</button>
        <button className="rounded-lg border px-4 py-2 font-semibold" name="decision" value="approve">Approve</button>
      </form>
    </Card>
  );
}
