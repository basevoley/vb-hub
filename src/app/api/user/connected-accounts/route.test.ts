import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, DELETE } from './route';
import { makeMockSupabase } from '@/test/utils';

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

vi.mock('@/lib/crypto', () => ({
  decryptToken: (s: string) => s.replace('enc:', ''),
  encryptToken: (s: string) => `enc:${s}`,
}));

vi.mock('@/lib/youtube-oauth', () => ({
  revokeToken: vi.fn().mockResolvedValue(undefined),
  refreshAccessToken: vi.fn(),
}));

const mockCreateClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => mockCreateClient(),
}));

const authUser = { id: 'user-1', email: 'user@test.com' };

const storedAccounts = [
  { id: 'acc-1', platform: 'youtube', account_name: 'My Channel', account_avatar: null, expires_at: null },
];

function makeReq(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

describe('GET /api/user/connected-accounts', () => {
  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns accounts without token fields', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: authUser, fromResult: { data: storedAccounts, error: null } }),
    );
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0]).not.toHaveProperty('oauth_token');
    expect(body[0]).not.toHaveProperty('refresh_token');
  });

  it('returns empty array when user has no accounts', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: authUser, fromResult: { data: [], error: null } }),
    );
    const res = await GET();
    expect(await res.json()).toEqual([]);
  });
});

describe('DELETE /api/user/connected-accounts', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({
        user: authUser,
        fromResult: { data: { oauth_token: 'enc:access-token' }, error: null },
      }),
    );
  });

  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const res = await DELETE(makeReq('/api/user/connected-accounts?accountId=acc-1'));
    expect(res.status).toBe(401);
  });

  it('returns 400 when accountId is missing', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: authUser }));
    const res = await DELETE(makeReq('/api/user/connected-accounts'));
    expect(res.status).toBe(400);
  });

  it('returns 404 when account is not found', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: authUser, fromResult: { data: null, error: { message: 'not found' } } }),
    );
    const res = await DELETE(makeReq('/api/user/connected-accounts?accountId=acc-999'));
    expect(res.status).toBe(404);
  });

  it('returns 204 on success', async () => {
    const res = await DELETE(makeReq('/api/user/connected-accounts?accountId=acc-1'));
    expect(res.status).toBe(204);
  });
});
