import { createClient } from '@/lib/supabase/server';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { refreshAccessToken } from '@/lib/youtube-oauth';

const EXPIRY_BUFFER_MS = 5 * 60 * 1000;

export async function getValidYouTubeToken(accountId: string, userId: string): Promise<string> {
  const supabase = await createClient();

  const { data: account, error } = await supabase
    .from('user_connected_accounts')
    .select('oauth_token, refresh_token, expires_at')
    .eq('id', accountId)
    .eq('user_id', userId)
    .single();

  if (error || !account) throw new Error('YouTube account not found');

  const needsRefresh =
    account.expires_at &&
    new Date(account.expires_at).getTime() - Date.now() < EXPIRY_BUFFER_MS;

  if (needsRefresh && account.refresh_token) {
    const plainRefresh = decryptToken(account.refresh_token);
    const { access_token, expires_at } = await refreshAccessToken(plainRefresh);
    await supabase
      .from('user_connected_accounts')
      .update({ oauth_token: encryptToken(access_token), expires_at })
      .eq('id', accountId)
      .eq('user_id', userId);
    return access_token;
  }

  return decryptToken(account.oauth_token);
}
