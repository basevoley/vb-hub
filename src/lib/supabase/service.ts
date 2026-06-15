import { createClient } from '@supabase/supabase-js';

// Service-role client — bypasses RLS. Server-only; never expose to browser.
// Use only in sync jobs and admin routes.
export function createServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}
