import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { exchangeCodeForTokens, fetchChannelInfo } from '@/lib/youtube-oauth';
import { encryptToken } from '@/lib/crypto';

const STATE_COOKIE = 'yt_oauth_state';

function clearStateCookie(res: NextResponse): void {
  res.cookies.set(STATE_COOKIE, '', { httpOnly: true, maxAge: 0, path: '/' });
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const stateParam = searchParams.get('state');
  const stateCookie = req.cookies.get(STATE_COOKIE)?.value;
  const code = searchParams.get('code');

  const origin = `${req.nextUrl.protocol}//${req.headers.get('host')}`;

  const errorRedirect = (reason: string) => {
    const res = NextResponse.redirect(`${origin}/cuenta?error=${reason}`);
    clearStateCookie(res);
    return res;
  };

  if (!stateCookie || !stateParam || stateCookie !== stateParam) {
    return errorRedirect('state_mismatch');
  }

  if (!code) {
    return errorRedirect('missing_code');
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(`${origin}/login?next=/cuenta`);
  }

  try {
    const tokens = await exchangeCodeForTokens(code);
    const channel = await fetchChannelInfo(tokens.access_token);

    const encryptedAccess  = encryptToken(tokens.access_token);
    const encryptedRefresh = tokens.refresh_token ? encryptToken(tokens.refresh_token) : null;
    const expiresAt        = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

    await supabase.from('user_connected_accounts').upsert(
      {
        user_id:       user.id,
        platform:      'youtube',
        account_name:  channel.channelName,
        account_avatar: channel.channelAvatar,
        oauth_token:   encryptedAccess,
        refresh_token: encryptedRefresh,
        expires_at:    expiresAt,
      },
      { onConflict: 'user_id,platform,account_name' },
    );
  } catch {
    return errorRedirect('oauth_failed');
  }

  const res = NextResponse.redirect(`${origin}/cuenta?connected=true`);
  clearStateCookie(res);
  return res;
}
