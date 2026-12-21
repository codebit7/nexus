import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

async function resilientFetch(url: RequestInfo | URL, options: RequestInit = {}) {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetch(url, { ...options, cache: 'no-store' });
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
  }

  throw lastError;
}

// Server-only — bypasses RLS. Never import this in client components.
export const supabaseAdmin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: resilientFetch,
    },
  }
);
