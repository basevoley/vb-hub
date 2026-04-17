import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

const mockCreateClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => mockCreateClient(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeReq(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

function mockSession(session: { access_token: string; refresh_token: string } | null) {
  mockCreateClient.mockReturnValue({
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session } }) },
  });
}

const SESSION = { access_token: 'tok-access', refresh_token: 'tok-refresh' };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/auth/tracker-launch', () => {
  const originalTrackerUrl = process.env.TRACKER_URL;

  beforeEach(() => {
    process.env.TRACKER_URL = 'http://localhost:3000';
  });

  afterEach(() => {
    process.env.TRACKER_URL = originalTrackerUrl;
  });

  it('redirects to tracker with tokens when session exists', async () => {
    mockSession(SESSION);

    const res = await GET(makeReq('/api/auth/tracker-launch'));

    expect(res.status).toBe(307);
    const location = res.headers.get('location')!;
    expect(location).toContain('access_token=tok-access');
    expect(location).toContain('refresh_token=tok-refresh');
    expect(location).toMatch(/^http:\/\/localhost:3000/);
  });

  it('redirects to /login?next=tracker when no session', async () => {
    mockSession(null);

    const res = await GET(makeReq('/api/auth/tracker-launch'));

    expect(res.status).toBe(307);
    const location = res.headers.get('location')!;
    expect(location).toContain('/login?next=tracker');
  });

  it('forwards extra query params to the tracker URL', async () => {
    mockSession(SESSION);

    const res = await GET(makeReq('/api/auth/tracker-launch?home=TeamA&away=TeamB&matchId=123'));

    const location = res.headers.get('location')!;
    expect(location).toContain('home=TeamA');
    expect(location).toContain('away=TeamB');
    expect(location).toContain('matchId=123');
  });

  it('does not forward access_token or refresh_token from the incoming request', async () => {
    mockSession(SESSION);

    // Simulate a malicious or accidental incoming request that already has tokens
    const res = await GET(makeReq('/api/auth/tracker-launch?access_token=evil&refresh_token=evil'));

    const location = res.headers.get('location')!;
    const params = new URL(location).searchParams;
    // Should use session tokens, not the ones from the incoming request
    expect(params.get('access_token')).toBe('tok-access');
    expect(params.get('refresh_token')).toBe('tok-refresh');
  });

  it('falls back to http://localhost:3000 when TRACKER_URL is not set', async () => {
    delete process.env.TRACKER_URL;
    mockSession(SESSION);

    const res = await GET(makeReq('/api/auth/tracker-launch'));

    expect(res.headers.get('location')).toMatch(/^http:\/\/localhost:3000/);
  });
});
