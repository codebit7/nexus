'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { decideConsent } from '@/lib/oauth/consent';
import { getMembership } from './membership';

export async function decideAuthorizationAction(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const url = await decideConsent(
    supabase.auth.oauth,
    formData.get('authorization_id'),
    formData.get('decision'),
    Boolean(await getMembership(user.id)),
  );
  redirect(url);
}
