const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

function getRedirectUri(): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3002';
  return `${base}/api/auth/youtube/callback`;
}

export function buildAuthUrl(nonce: string): string {
  const params = new URLSearchParams({
    client_id:     process.env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri:  getRedirectUri(),
    response_type: 'code',
    scope:         'https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/youtube.force-ssl',
    access_type:   'offline',
    prompt:        'consent',
    state:         nonce,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

export async function exchangeCodeForTokens(code: string): Promise<TokenResponse> {
  if (process.env.YOUTUBE_MOCK === 'true' && process.env.NODE_ENV !== 'production') {
    return {
      access_token:  'mock-access-token',
      refresh_token: 'mock-refresh-token',
      expires_in:    3600,
      token_type:    'Bearer',
    };
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id:     process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri:  getRedirectUri(),
      grant_type:    'authorization_code',
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(`Token exchange failed: ${res.status}`), { body: err });
  }
  return res.json();
}

export interface RefreshResult {
  access_token: string;
  expires_at: string;
}

export async function refreshAccessToken(refreshToken: string): Promise<RefreshResult> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id:     process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      grant_type:    'refresh_token',
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(`Token refresh failed: ${res.status}`), { body: err });
  }

  const data = await res.json() as { access_token: string; expires_in: number };
  return {
    access_token: data.access_token,
    expires_at:   new Date(Date.now() + data.expires_in * 1000).toISOString(),
  };
}

export async function revokeToken(accessToken: string): Promise<void> {
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(accessToken)}`, { method: 'POST' });
}

export interface YouTubeChannelInfo {
  channelName: string;
  channelAvatar: string | null;
}

export async function fetchChannelInfo(accessToken: string): Promise<YouTubeChannelInfo> {
  if (process.env.YOUTUBE_MOCK === 'true' && process.env.NODE_ENV !== 'production') {
    return { channelName: 'Mock Channel', channelAvatar: null };
  }

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (!res.ok) throw new Error(`Failed to fetch channel info: ${res.status}`);

  const data = await res.json() as { items?: Array<{ snippet: { title: string; thumbnails?: { default?: { url: string } } } }> };
  const item = data.items?.[0];
  return {
    channelName:   item?.snippet.title ?? 'YouTube Channel',
    channelAvatar: item?.snippet.thumbnails?.default?.url ?? null,
  };
}
