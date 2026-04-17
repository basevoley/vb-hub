// Creates a Supabase client suitable for API route handlers.
//
// Supports two auth modes:
//   • Bearer token  — cross-origin calls from the tracker (Authorization header)
//   • Cookie-based  — same-origin calls from vb-hub browser clients
//
// RLS sees auth.uid() correctly in both cases because Supabase evaluates the JWT
// regardless of how it was delivered.

import { createServerClient } from '@supabase/ssr';
import { createClient as createBrowserClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { type NextRequest } from 'next/server';

export async function createApiClient(req: NextRequest) {
  const authHeader = req.headers.get('Authorization');

  if (authHeader?.startsWith('Bearer ')) {
    // Cross-origin — use the bearer token directly
    return createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { global: { headers: { Authorization: authHeader } } },
    );
  }

  // Same-origin — use SSR cookie-based client
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch { /* called from Server Component — middleware handles cookies */ }
        },
      },
    },
  );
}
