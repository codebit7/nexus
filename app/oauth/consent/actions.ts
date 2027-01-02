'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { decideConsent } from '@/lib/oauth/consent';
import { getMembership } from './membership';
import { recordConsent } from '@/lib/oauth/grants';
import { writeAudit } from '@/lib/security/audit-log';
import { grantedScopes } from '@/lib/oauth/scopes';

export async function decideAuthorizationAction(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

    const authorizationId = formData.get('authorization_id');
  const membership = await getMembership(user.id);
  if (formData.get('decision') === 'approve' && membership && typeof authorizationId === 'string') {
    await recordConsent(
      supabase.auth.oauth,
      authorizationId,
      { userId: user.id, orgId: membership.orgId },
      grantedScopes(formData.getAll('mcp_scope')),
    );
  }
  const url = await decideConsent(
    supabase.auth.oauth,
    authorizationId,
    formData.get('decision'),
    Boolean(membership),
  );
  if (formData.get('decision') === 'deny' && membership) {
    await writeAudit({ orgId: membership.orgId, userId: user.id, action: 'consent.denied', outcome: 'success' });
  }
  redirect(url);
  
}
