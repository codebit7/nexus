import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from './types';
import { isOAuthClientToken } from './oauth/token';

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const client = createClient(cookieStore, () => cookieStore.getAll());

  // A third-party OAuth token is for /api/mcp only, never a dashboard session.
  const { data: { session } } = await client.auth.getSession();
  return isOAuthClientToken(session?.access_token) ? createClient(cookieStore, () => []) : client;
}

function createClient(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  readCookies: () => { name: string; value: string }[],
) {
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: readCookies,
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Ignored — setAll is called from Server Components where
            // cookies are read-only. The proxy will handle the refresh.
          }
        },
      },
    }
  );
}
