import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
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

const validBody = {
  name: 'Torneo Test',
  type: 'tournament',
  start_date: '2026-05-10',
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/events/suggest', () => {
  beforeEach(() => {
    mockCreateClient.mockReturnValue(
      makeMockSupabase({
        fromResult: { data: makeEvent({ status: 'pending' }), error: null },
      }),
    );
  });

  it('creates a pending event for authenticated user', async () => {
    const req = makeReq('/api/events/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockReturnValue(makeMockSupabase({ user: null }));
    const req = makeReq('/api/events/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 when name is missing', async () => {
    const req = makeReq('/api/events/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'tournament', start_date: '2026-05-10' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when type is missing', async () => {
    const req = makeReq('/api/events/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', start_date: '2026-05-10' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when start_date is missing', async () => {
    const req = makeReq('/api/events/suggest', {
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
        fromResult: { data: null, error: { message: 'DB error' } },
      }),
    );
    const req = makeReq('/api/events/suggest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
