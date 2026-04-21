import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

vi.mock('@/lib/youtube-oauth', () => ({
  buildAuthUrl: (nonce: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${nonce}`,
}));

const mockGetUser = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => Promise.resolve({ auth: { getUser: mockGetUser } }),
}));

const authUser = { id: 'user-1', email: 'user@test.com' };

function makeReq() {
  return new NextRequest('http://localhost:3002/api/auth/youtube');
}

describe('GET /api/auth/youtube', () => {
  beforeEach(() => {
    mockGetUser.mockResolvedValue({ data: { user: authUser } });
    process.env.YOUTUBE_MOCK = 'false';
    process.env.NODE_ENV = 'test';
  });

  it('redirects unauthenticated users to login', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(makeReq());
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/login');
  });

  it('sets yt_oauth_state cookie on authenticated request', async () => {
    const res = await GET(makeReq());
    const cookie = res.cookies.get('yt_oauth_state');
    expect(cookie).toBeDefined();
    expect(cookie?.value).toHaveLength(32);
  });

  it('redirects to Google OAuth URL when YOUTUBE_MOCK is false', async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('accounts.google.com');
  });

  it('redirects to mock consent page when YOUTUBE_MOCK is true', async () => {
    process.env.YOUTUBE_MOCK = 'true';
    const res = await GET(makeReq());
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/youtube-mock-consent');
  });
});
