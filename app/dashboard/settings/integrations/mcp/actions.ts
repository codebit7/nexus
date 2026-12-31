'use server';

import { revalidatePath } from 'next/cache';
import { connectionOwner, disconnect, updatePermissions } from '@/lib/oauth/connections';
import { getRequestSession } from '@/lib/db/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export async function revokeConnectionAction(clientId: string): Promise<{ error: string | null }> {
  const owner = connectionOwner(await getRequestSession());
  if (!owner) return { error: 'Not authorized.' };
  if (typeof clientId !== 'string' || !clientId || clientId.length > 200) return { error: 'Connection not found.' };

  try {
    const supabase = await createSupabaseServerClient();
    await disconnect(owner, supabase.auth.oauth, clientId);
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'The connection could not be revoked.' };
  } finally {
    revalidatePath('/dashboard/settings/integrations/mcp');
  }
}

export async function updatePermissionsAction(clientId: string, scopes: string[]): Promise<{ error: string | null }> {
  const owner = connectionOwner(await getRequestSession());
  if (!owner) return { error: 'Not authorized.' };
  if (typeof clientId !== 'string' || !clientId || clientId.length > 200 || !Array.isArray(scopes)) {
    return { error: 'Connection not found.' };
  }

  try {
    await updatePermissions(owner, clientId, scopes);
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Permissions could not be saved.' };
  } finally {
    revalidatePath('/dashboard/settings/integrations/mcp');
  }
}
