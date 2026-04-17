import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PATCH, DELETE } from './route';
import { makeMockSupabase } from '@/test/utils';
import { makeEvent } from '@/test/fixtures/events';

// ── Module mocks ──────────────────────────────────────────────────────────────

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

const params = Promise.resolve({ id: 'evt-1' });
const adminUser = { id: 'admin-1', email: 'admin@example.com', app_metadata: { is_admin: true } };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/events/[id]', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ fromResult: { data: makeEvent(), error: null } }),
    );
  });

  it('returns event by id', async () => {
    const res = await GET(makeReq('/api/events/evt-1'), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('Torneo Ciudad de Madrid');
  });

  it('returns 404 when event not found', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ fromResult: { data: null, error: { message: 'Not found' } } }),
    );
    const res = await GET(makeReq('/api/events/unknown'), { params });
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/events/[id]', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({
        user: adminUser,
        fromResult: { data: makeEvent({ status: 'published' }), error: null },
      }),
    );
  });

  it('updates event when admin', async () => {
    const req = makeReq('/api/events/evt-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'published' }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('published');
  });

  it('returns 403 when not admin', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/events/evt-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'published' }),
    });
    const res = await PATCH(req, { params });
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/events/[id]', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: adminUser, fromResult: { error: null } }),
    );
  });

  it('deletes event when admin', async () => {
    const res = await DELETE(makeReq('/api/events/evt-1', { method: 'DELETE' }), { params });
    expect(res.status).toBe(204);
  });

  it('returns 403 when not admin', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const res = await DELETE(makeReq('/api/events/evt-1', { method: 'DELETE' }), { params });
    expect(res.status).toBe(403);
  });

  it('returns 500 on database error', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ user: adminUser, fromResult: { error: { message: 'DB error' } } }),
    );
    const res = await DELETE(makeReq('/api/events/evt-1', { method: 'DELETE' }), { params });
    expect(res.status).toBe(500);
  });
});
