import { supabaseAdmin } from '@/lib/supabase-admin';

export async function getMembership(userId: string) {
  const { data } = await (supabaseAdmin as any)
    .from('team_members')
    .select('user_role, org_id, organisations(name)')
    .eq('id', userId)
    .maybeSingle();
  if (!data?.org_id) return null;
    return { orgId: data.org_id as string, role: data.user_role as string, organisation: (data.organisations?.name ?? 'your workspace') as string };
}
