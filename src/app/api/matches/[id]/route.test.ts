import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { makeMockSupabase } from '@/test/utils';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

const mockCreateClient = vi.fn();
vi.mock('@/lib/supabase/api', () => ({
  createApiClient: () => mockCreateClient(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeReq(id: string) {
  return new NextRequest(`http://localhost/api/matches/${id}`);
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const fullMatch = {
  id: 'match-uuid-1',
  home_team_name: 'CV Madrid',
  away_team_name: 'CV Barcelona',
  home_sets_won: 3,
  away_sets_won: 1,
  max_sets: 5,
  websocket_key: 'abc123',
  created_at: '2026-04-17T10:00:00Z',
  set_results: [
    { id: 'sr-1', match_id: 'match-uuid-1', set_number: 1, home_score: 25, away_score: 20 },
  ],
  match_stats: [
    { id: 'ms-1', match_id: 'match-uuid-1', team_side: 'home', serve: 80, ace: 5 },
    { id: 'ms-2', match_id: 'match-uuid-1', team_side: 'away', serve: 75, ace: 3 },
  ],
  match_streams: [],
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/matches/[id]', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: null, fromResult: { data: fullMatch, error: null } }),
    );
  });

  it('returns match with nested set_results and match_stats', async () => {
    const res = await GET(makeReq('match-uuid-1'), makeParams('match-uuid-1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe('match-uuid-1');
    expect(body.set_results).toHaveLength(1);
    expect(body.match_stats).toHaveLength(2);
  });

  it('returns 404 when match does not exist', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: null, fromResult: { data: null, error: { message: 'not found' } } }),
    );
    const res = await GET(makeReq('nonexistent'), makeParams('nonexistent'));
    expect(res.status).toBe(404);
  });
});
