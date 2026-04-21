import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { revokeToken, refreshAccessToken } from '@/lib/youtube-oauth';

// ── GET /api/user/connected-accounts ─────────────────────────────────────────
// Returns the current user's connected accounts (safe fields only — no tokens).

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json([], { status: 401 });

  const { data, error } = await supabase
    .from('user_connected_accounts')
    .select('id, platform, account_name, account_avatar, expires_at')
    .eq('user_id', user.id)
    .order('created_at');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

// ── DELETE /api/user/connected-accounts?accountId=... ────────────────────────
// Revokes the token with the provider, then removes the account row.

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const accountId = req.nextUrl.searchParams.get('accountId');
  if (!accountId) return NextResponse.json({ error: 'Missing accountId' }, { status: 400 });

  const { data: account, error: fetchError } = await supabase
    .from('user_connected_accounts')
    .select('oauth_token')
    .eq('id', accountId)
    .eq('user_id', user.id)
    .single();

  if (fetchError || !account) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  try {
    const accessToken = decryptToken(account.oauth_token);
    await revokeToken(accessToken);
  } catch {
    // Revocation is best-effort — proceed with deletion regardless
  }

  await supabase
    .from('user_connected_accounts')
    .delete()
    .eq('id', accountId)
    .eq('user_id', user.id);

  return new NextResponse(null, { status: 204 });
}

// ── POST /api/user/connected-accounts/refresh ─────────────────────────────────
// (Internal use) Refreshes an expired access token and updates the DB row.
// Exported as a named function — not an HTTP route — used by get-valid-youtube-token.

export async function refreshAndStore(accountId: string, userId: string): Promise<string> {
  const supabase = await createClient();

  const { data: account, error } = await supabase
    .from('user_connected_accounts')
    .select('refresh_token')
    .eq('id', accountId)
    .eq('user_id', userId)
    .single();

  if (error || !account?.refresh_token) throw new Error('Cannot refresh: no refresh token');

  const plainRefresh = decryptToken(account.refresh_token);
  const { access_token, expires_at } = await refreshAccessToken(plainRefresh);

  await supabase
    .from('user_connected_accounts')
    .update({ oauth_token: encryptToken(access_token), expires_at })
    .eq('id', accountId)
    .eq('user_id', userId);

  return access_token;
}
