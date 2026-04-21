import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { makeSupabaseChain } from '@/test/utils';

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

const mockCreateClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => mockCreateClient(),
}));

vi.mock('@/lib/get-valid-youtube-token', () => ({
  getValidYouTubeToken: vi.fn().mockResolvedValue('valid-access-token'),
}));

vi.mock('@/services/youtube', () => ({
  youtubeService: {
    createScheduledBroadcast: vi.fn().mockResolvedValue({
      broadcastId: 'yt-broadcast-1',
      watchUrl: 'https://www.youtube.com/watch?v=yt-broadcast-1',
      streamKey: 'sk-abc123',
      streamId: 'yt-stream-1',
    }),
  },
}));

// Grabbed after mock is set up so we can override per-test
let mockCreateBroadcast: ReturnType<typeof vi.fn>;

const authUser = { id: 'user-1', email: 'user@test.com' };

const validBody = {
  accountId: 'acc-1',
  scheduledAt: '2026-05-01T18:00',
  title: 'CV Madrid vs CV Barcelona',
  description: 'Partido de liga',
  privacyStatus: 'public',
};

const fmvBody = {
  ...validBody,
  fmvMatchId: 'fmv-123',
  homeTeamName: 'CV Madrid',
  awayTeamName: 'CV Barcelona',
  competitionName: 'Liga Madrileña',
};

function makeReq(id: string, body: unknown) {
  return new NextRequest(`http://localhost/api/matches/${id}/streams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// Builds a Supabase mock where each table name maps to a specific result.
// Calls to tables not in the map return { data: null, error: null }.
function makeMultiTableSupabase({
  user = authUser as typeof authUser | null,
  tables = {} as Record<string, { data: unknown; error: unknown }>,
} = {}) {
  const getUser = vi.fn().mockResolvedValue({ data: { user } });
  const from = vi.fn((table: string) => {
    const result = tables[table] ?? { data: null, error: null };
    return makeSupabaseChain(result);
  });
  return { auth: { getUser }, from };
}

describe('POST /api/matches/[id]/streams — existing match', () => {
  beforeEach(async () => {
    const { youtubeService } = await import('@/services/youtube');
    mockCreateBroadcast = vi.mocked(youtubeService.createScheduledBroadcast);
    mockCreateBroadcast.mockResolvedValue({
      broadcastId: 'yt-broadcast-1',
      watchUrl: 'https://www.youtube.com/watch?v=yt-broadcast-1',
      streamKey: 'sk-abc123',
      streamId: 'yt-stream-1',
    });
    mockCreateClient.mockReturnValue(makeMultiTableSupabase({
      tables: {
        user_connected_accounts: { data: { account_name: 'My Channel', account_avatar: null }, error: null },
        match_streams:           { data: { id: 'stream-uuid-1' }, error: null },
      },
    }));
  });

  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMultiTableSupabase({ user: null }));
    const res = await POST(makeReq('match-uuid', validBody), { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid JSON', async () => {
    const req = new NextRequest('http://localhost/api/matches/match-uuid/streams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(400);
  });

  it('returns 400 when required fields are missing', async () => {
    const res = await POST(
      makeReq('match-uuid', { accountId: 'acc-1' }),
      { params: Promise.resolve({ id: 'match-uuid' }) },
    );
    expect(res.status).toBe(400);
  });

  it('returns 201 with watchUrl and streamKey on success', async () => {
    const res = await POST(makeReq('match-uuid', validBody), { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.watchUrl).toBe('https://www.youtube.com/watch?v=yt-broadcast-1');
    expect(body.streamKey).toBe('sk-abc123');
    expect(body.matchId).toBe('match-uuid');
  });

  it('returns 502 when YouTube API throws', async () => {
    mockCreateBroadcast.mockRejectedValueOnce(
      Object.assign(new Error('YouTube API error 403'), { ytError: { error: { message: 'quota exceeded' } } }),
    );
    const res = await POST(makeReq('match-uuid', validBody), { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(502);
  });

  it('returns 400 when token lookup fails', async () => {
    const { getValidYouTubeToken } = await import('@/lib/get-valid-youtube-token');
    vi.mocked(getValidYouTubeToken).mockRejectedValueOnce(new Error('Account not found'));
    const res = await POST(makeReq('match-uuid', validBody), { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(400);
  });

  it('returns 500 when match_streams insert fails', async () => {
    mockCreateClient.mockReturnValue(makeMultiTableSupabase({
      tables: {
        user_connected_accounts: { data: { account_name: 'My Channel', account_avatar: null }, error: null },
        match_streams:           { data: null, error: { message: 'insert failed' } },
      },
    }));
    const res = await POST(makeReq('match-uuid', validBody), { params: Promise.resolve({ id: 'match-uuid' }) });
    expect(res.status).toBe(500);
  });
});

describe('POST /api/matches/new/streams — FMV placeholder', () => {
  beforeEach(async () => {
    const { youtubeService } = await import('@/services/youtube');
    mockCreateBroadcast = vi.mocked(youtubeService.createScheduledBroadcast);
    mockCreateBroadcast.mockResolvedValue({
      broadcastId: 'yt-broadcast-1',
      watchUrl: 'https://www.youtube.com/watch?v=yt-broadcast-1',
      streamKey: 'sk-abc123',
      streamId: 'yt-stream-1',
    });
    // Default: no existing placeholder, insert succeeds
    mockCreateClient.mockReturnValue(makeMultiTableSupabase({
      tables: {
        saved_matches:           { data: { id: 'placeholder-uuid' }, error: null },
        user_connected_accounts: { data: { account_name: 'My Channel', account_avatar: null }, error: null },
        match_streams:           { data: { id: 'stream-uuid-1' }, error: null },
      },
    }));
  });

  it('returns 400 when homeTeamName is missing', async () => {
    const res = await POST(
      makeReq('new', { ...validBody, fmvMatchId: 'fmv-123', awayTeamName: 'CV Barcelona' }),
      { params: Promise.resolve({ id: 'new' }) },
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 when awayTeamName is missing', async () => {
    const res = await POST(
      makeReq('new', { ...validBody, fmvMatchId: 'fmv-123', homeTeamName: 'CV Madrid' }),
      { params: Promise.resolve({ id: 'new' }) },
    );
    expect(res.status).toBe(400);
  });

  it('returns 201 and uses placeholder matchId in response', async () => {
    const res = await POST(makeReq('new', fmvBody), { params: Promise.resolve({ id: 'new' }) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.matchId).toBe('placeholder-uuid');
    expect(body.watchUrl).toContain('youtube.com');
  });

  it('returns 500 when saved_matches insert fails', async () => {
    mockCreateClient.mockReturnValue(makeMultiTableSupabase({
      tables: {
        saved_matches: { data: null, error: { message: 'constraint violation' } },
      },
    }));
    const res = await POST(makeReq('new', fmvBody), { params: Promise.resolve({ id: 'new' }) });
    expect(res.status).toBe(500);
  });

  it('reuses existing placeholder when fmv_match_id already has a saved_matches row', async () => {
    // Simulate: select finds existing row → skip insert → proceed to broadcast
    const fromSpy = vi.fn((table: string) => {
      if (table === 'saved_matches') return makeSupabaseChain({ data: { id: 'existing-uuid' }, error: null });
      if (table === 'user_connected_accounts') return makeSupabaseChain({ data: { account_name: 'My Channel', account_avatar: null }, error: null });
      return makeSupabaseChain({ data: { id: 'stream-uuid-1' }, error: null });
    });
    mockCreateClient.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: authUser } }) }, from: fromSpy });

    const res = await POST(makeReq('new', fmvBody), { params: Promise.resolve({ id: 'new' }) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.matchId).toBe('existing-uuid');
  });

  it('creates new placeholder when no existing fmv_match_id row found', async () => {
    // Simulate: select returns null → insert proceeds
    let savedMatchesCallCount = 0;
    const fromSpy = vi.fn((table: string) => {
      if (table === 'saved_matches') {
        savedMatchesCallCount++;
        // First call (select/maybeSingle) → null; second call (insert) → new row
        return makeSupabaseChain(
          savedMatchesCallCount === 1
            ? { data: null, error: null }
            : { data: { id: 'new-placeholder-uuid' }, error: null },
        );
      }
      if (table === 'user_connected_accounts') return makeSupabaseChain({ data: { account_name: 'My Channel', account_avatar: null }, error: null });
      return makeSupabaseChain({ data: { id: 'stream-uuid-1' }, error: null });
    });
    mockCreateClient.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: authUser } }) }, from: fromSpy });

    const res = await POST(makeReq('new', fmvBody), { params: Promise.resolve({ id: 'new' }) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.matchId).toBe('new-placeholder-uuid');
    expect(savedMatchesCallCount).toBe(2);
  });

  it('inserts saved_matches without fmv select when fmvMatchId is absent', async () => {
    const fromSpy = vi.fn((table: string) => {
      if (table === 'saved_matches') return makeSupabaseChain({ data: { id: 'new-match-uuid' }, error: null });
      if (table === 'user_connected_accounts') return makeSupabaseChain({ data: { account_name: 'My Channel', account_avatar: null }, error: null });
      return makeSupabaseChain({ data: { id: 'stream-uuid-1' }, error: null });
    });
    mockCreateClient.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: authUser } }) }, from: fromSpy });

    const bodyWithoutFmv = { ...validBody, homeTeamName: 'CV Madrid', awayTeamName: 'CV Barcelona' };
    const res = await POST(makeReq('new', bodyWithoutFmv), { params: Promise.resolve({ id: 'new' }) });
    expect(res.status).toBe(201);
    expect(fromSpy).toHaveBeenCalledWith('saved_matches');
  });
});
