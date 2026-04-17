import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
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

function makeReq(url: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(`http://localhost${url}`, init);
}

const authUser = { id: 'user-1', email: 'user@example.com', app_metadata: {} };

const validBody = {
  homeTeamName: 'CV Madrid',
  awayTeamName: 'CV Barcelona',
  homeSetsWon: 3,
  awaySetsWon: 1,
  maxSets: 5,
  websocketKey: 'abc123',
  setResults: [
    { setNumber: 1, homeScore: 25, awayScore: 20 },
    { setNumber: 2, homeScore: 23, awayScore: 25 },
    { setNumber: 3, homeScore: 25, awayScore: 18 },
    { setNumber: 4, homeScore: 25, awayScore: 22 },
  ],
  homeStats: {
    serve: 80, ace: 5, serveError: 8,
    reception: 60, receptionError: 4,
    dig: 40, digError: 3,
    attack: 100, attackPoint: 35, attackError: 12,
    block: 20, blockPoint: 8, blockOut: 3,
    fault: 5,
  },
  awayStats: {
    serve: 75, ace: 3, serveError: 10,
    reception: 55, receptionError: 6,
    dig: 38, digError: 5,
    attack: 90, attackPoint: 28, attackError: 15,
    block: 18, blockPoint: 6, blockOut: 4,
    fault: 7,
  },
};

const savedMatch = {
  id: 'match-uuid-1',
  home_team_name: 'CV Madrid',
  away_team_name: 'CV Barcelona',
  home_sets_won: 3,
  away_sets_won: 1,
  max_sets: 5,
  websocket_key: 'abc123',
  created_at: '2026-04-17T10:00:00Z',
};

// ── GET tests ─────────────────────────────────────────────────────────────────

describe('GET /api/matches', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: null, fromResult: { data: [savedMatch], error: null } }),
    );
  });

  it('returns list of matches', async () => {
    const res = await GET(makeReq('/api/matches'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].home_team_name).toBe('CV Madrid');
  });

  it('returns empty array when no matches', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: null, fromResult: { data: [], error: null } }),
    );
    const res = await GET(makeReq('/api/matches'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns 500 on database error', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: null, fromResult: { data: null, error: { message: 'DB error' } } }),
    );
    const res = await GET(makeReq('/api/matches'));
    expect(res.status).toBe(500);
  });
});

// ── POST tests ────────────────────────────────────────────────────────────────

describe('POST /api/matches', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: authUser, fromResult: { data: { id: 'match-uuid-1' }, error: null } }),
    );
  });

  it('creates match and returns 201 with id', async () => {
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe('match-uuid-1');
  });

  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 when homeTeamName is missing', async () => {
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validBody, homeTeamName: '' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when setResults is missing', async () => {
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validBody, setResults: undefined }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when homeStats is missing', async () => {
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validBody, homeStats: undefined }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 on invalid JSON', async () => {
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 500 on database error when inserting match', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: authUser, fromResult: { data: null, error: { message: 'DB error' } } }),
    );
    const req = makeReq('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
