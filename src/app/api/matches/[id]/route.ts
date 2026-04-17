import { type NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// ── GET /api/matches/[id] ─────────────────────────────────────────────────────
// Public. Returns a single match with set results, stats, and stream links.

export async function GET(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const supabase = await createApiClient(req);

  const { data, error } = await supabase
    .from('saved_matches')
    .select('*, set_results(*), match_stats(*), match_streams(*)')
    .eq('id', id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Match not found' }, { status: 404 });
  }

  return NextResponse.json(data);
}
