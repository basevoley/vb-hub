import { type NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { buildAuthUrl } from '@/lib/youtube-oauth';

const STATE_COOKIE = 'yt_oauth_state';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL('/login?next=/cuenta', req.url));
  }

  const nonce = randomBytes(16).toString('hex');

  const isMock = process.env.YOUTUBE_MOCK === 'true' && process.env.NODE_ENV !== 'production';
  const origin = `${req.nextUrl.protocol}//${req.headers.get('host')}`;
  const destination = isMock
    ? `${origin}/youtube-mock-consent?state=${nonce}`
    : buildAuthUrl(nonce);

  const res = NextResponse.redirect(destination);
  res.cookies.set(STATE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 300,
    path: '/',
  });
  return res;
}
