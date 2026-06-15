import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, DELETE } from './route';
import { makeMockSupabase } from '@/test/utils';

// ── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [], set: vi.fn() }),
}));

const mockCreateClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => mockCreateClient(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

type NextRequestInit = ConstructorParameters<typeof NextRequest>[1];

function makeReq(url: string, init?: NextRequestInit) {
  return new NextRequest(`http://localhost${url}`, init);
}

const sampleTeams = [
  { id: 'ft-1', grupo_id: '300', team_id: 'club1', team_name: 'CV Alcalá' },
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/user/teams', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ fromResult: { data: sampleTeams, error: null } }));
  });

  it('returns team list for authenticated user', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].team_name).toBe('CV Alcalá');
  });

  it('returns 401 when user is not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns empty array when user has no followed teams', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ fromResult: { data: [], error: null } }));
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });
});

describe('POST /api/user/teams', () => {
  const validPayload = { grupoId: '300', teamId: 'club1', teamName: 'CV Alcalá' };

  beforeEach(() => {
    mockCreateClient.mockReturnValue(makeMockSupabase({
      fromResult: { data: { id: 'ft-1', ...validPayload }, error: null },
    }));
  });

  it('creates a followed team for authenticated user', async () => {
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it('returns 401 when user is not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('accepts POST without grupoId (now optional)', async () => {
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'club1', teamName: 'CV Alcalá' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it('returns 400 when teamId is missing', async () => {
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupoId: '300', teamName: 'CV Alcalá' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when teamName is missing', async () => {
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupoId: '300', teamId: 'club1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 500 on Supabase error', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({
      fromResult: { data: null, error: { message: 'DB error' } },
    }));
    const req = makeReq('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPayload),
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});

describe('DELETE /api/user/teams', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(makeMockSupabase({
      fromResult: { error: null },
    }));
  });

  it('deletes a followed team for authenticated user', async () => {
    const req = makeReq('/api/user/teams?grupoId=300&teamId=club1', { method: 'DELETE' });
    const res = await DELETE(req);
    expect(res.status).toBe(204);
  });

  it('returns 401 when user is not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/user/teams?grupoId=300&teamId=club1', { method: 'DELETE' });
    const res = await DELETE(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 when grupoId is missing', async () => {
    const req = makeReq('/api/user/teams?teamId=club1', { method: 'DELETE' });
    const res = await DELETE(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when teamId is missing', async () => {
    const req = makeReq('/api/user/teams?grupoId=300', { method: 'DELETE' });
    const res = await DELETE(req);
    expect(res.status).toBe(400);
  });
});
