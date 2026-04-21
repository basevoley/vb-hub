import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

vi.mock('@/lib/youtube-oauth', () => ({
  exchangeCodeForTokens: vi.fn().mockResolvedValue({
    access_token: 'at', refresh_token: 'rt', expires_in: 3600, token_type: 'Bearer',
  }),
  fetchChannelInfo: vi.fn().mockResolvedValue({
    channelName: 'Test Channel', channelAvatar: null,
  }),
}));

vi.mock('@/lib/crypto', () => ({
  encryptToken: (s: string) => `enc:${s}`,
}));

const mockGetUser = vi.fn();
const mockUpsert  = vi.fn().mockResolvedValue({ error: null });
const mockFrom    = vi.fn(() => ({ upsert: mockUpsert }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => Promise.resolve({ auth: { getUser: mockGetUser }, from: mockFrom }),
}));

const NONCE = 'abcdef1234567890abcdef1234567890';
const authUser = { id: 'user-1', email: 'user@test.com' };

function makeReq(params: Record<string, string>, stateCookie?: string) {
  const url = new URL('http://localhost:3002/api/auth/youtube/callback');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers = new Headers();
  if (stateCookie) headers.set('cookie', `yt_oauth_state=${stateCookie}`);
  return new NextRequest(url.toString(), { headers });
}

describe('GET /api/auth/youtube/callback', () => {
  beforeEach(() => {
    mockGetUser.mockResolvedValue({ data: { user: authUser } });
    mockUpsert.mockResolvedValue({ error: null });
  });

  it('redirects with error when state is missing', async () => {
    const res = await GET(makeReq({ code: 'code123' }));
    expect(res.headers.get('location')).toContain('error=state_mismatch');
  });

  it('redirects with error when state does not match cookie', async () => {
    const res = await GET(makeReq({ code: 'code123', state: 'wrong' }, NONCE));
    expect(res.headers.get('location')).toContain('error=state_mismatch');
  });

  it('redirects with error when code is missing', async () => {
    const res = await GET(makeReq({ state: NONCE }, NONCE));
    expect(res.headers.get('location')).toContain('error=missing_code');
  });

  it('redirects to login when user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(makeReq({ code: 'code123', state: NONCE }, NONCE));
    expect(res.headers.get('location')).toContain('/login');
  });

  it('redirects to /cuenta?connected=true on success', async () => {
    const res = await GET(makeReq({ code: 'code123', state: NONCE }, NONCE));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/cuenta?connected=true');
  });

  it('clears the yt_oauth_state cookie on success', async () => {
    const res = await GET(makeReq({ code: 'code123', state: NONCE }, NONCE));
    const cleared = res.cookies.get('yt_oauth_state');
    expect(cleared?.value ?? '').toBe('');
  });

  it('upserts account data with encrypted tokens', async () => {
    await GET(makeReq({ code: 'code123', state: NONCE }, NONCE));
    expect(mockFrom).toHaveBeenCalledWith('user_connected_accounts');
    const upsertArg = mockUpsert.mock.calls[0][0];
    expect(upsertArg.oauth_token).toBe('enc:at');
    expect(upsertArg.refresh_token).toBe('enc:rt');
    expect(upsertArg.account_name).toBe('Test Channel');
  });

  it('redirects with error when token exchange throws', async () => {
    const { exchangeCodeForTokens } = await import('@/lib/youtube-oauth');
    vi.mocked(exchangeCodeForTokens).mockRejectedValueOnce(new Error('Google error'));
    const res = await GET(makeReq({ code: 'bad-code', state: NONCE }, NONCE));
    expect(res.headers.get('location')).toContain('error=oauth_failed');
  });
});
