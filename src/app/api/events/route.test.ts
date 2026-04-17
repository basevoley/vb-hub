import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { makeMockSupabase } from '@/test/utils';
import { makeEvent, publishedEvents } from '@/test/fixtures/events';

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

const adminUser = { id: 'admin-1', email: 'admin@example.com', app_metadata: { is_admin: true } };
const regularUser = { id: 'user-1', email: 'user@example.com', app_metadata: {} };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/events', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ fromResult: { data: publishedEvents, error: null } }),
    );
  });

  it('returns published events', async () => {
    const res = await GET(makeReq('/api/events'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(2);
    expect(body[0].name).toBe('Torneo Ciudad de Madrid');
  });

  it('returns empty array when no events match', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ fromResult: { data: [], error: null } }),
    );
    const res = await GET(makeReq('/api/events'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it('returns 500 on database error', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({ fromResult: { data: null, error: { message: 'DB error' } } }),
    );
    const res = await GET(makeReq('/api/events'));
    expect(res.status).toBe(500);
  });
});

describe('POST /api/events', () => {
  const validBody = {
    name: 'Torneo Test',
    type: 'tournament',
    start_date: '2026-05-10',
    status: 'published',
  };

  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({
        user: adminUser,
        fromResult: { data: makeEvent(), error: null },
      }),
    );
  });

  it('creates event when admin', async () => {
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it('returns 403 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('returns 403 when regular user (not admin)', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: regularUser }));
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 when name is missing', async () => {
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'tournament', start_date: '2026-05-10' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when type is missing', async () => {
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', start_date: '2026-05-10' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when start_date is missing', async () => {
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', type: 'tournament' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 500 on database error', async () => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({
        user: adminUser,
        fromResult: { data: null, error: { message: 'DB error' } },
      }),
    );
    const req = makeReq('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
