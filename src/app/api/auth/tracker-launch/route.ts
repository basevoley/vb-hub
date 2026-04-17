import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    return NextResponse.redirect(new URL('/login?next=tracker', req.url));
  }

  const trackerBase = process.env.TRACKER_URL ?? 'http://localhost:3000';
  const trackerUrl = new URL(trackerBase);

  trackerUrl.searchParams.set('access_token', session.access_token);
  trackerUrl.searchParams.set('refresh_token', session.refresh_token);

  // Forward any non-auth query params (e.g. ?home=X&away=Y from vb-hub match pages)
  for (const [key, value] of req.nextUrl.searchParams.entries()) {
    if (key !== 'access_token' && key !== 'refresh_token') {
      trackerUrl.searchParams.set(key, value);
    }
  }

  return NextResponse.redirect(trackerUrl.toString());
}
