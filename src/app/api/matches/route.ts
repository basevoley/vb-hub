import { type NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { type SaveMatchBody, type RawTeamStatsBody } from '@/services/matches/types';

// ── GET /api/matches ──────────────────────────────────────────────────────────
// Public. Returns recent completed matches with optional filters.
// Query params: ?userId=, ?home=, ?away=, ?limit=

export async function GET(req: NextRequest) {
  const supabase = await createApiClient(req);
  const { searchParams } = req.nextUrl;

  const fmvMatchId = searchParams.get('fmvMatchId');

  let query = supabase
    .from('saved_matches')
    .select(fmvMatchId
      ? 'id, fmv_match_id, home_team_name, away_team_name, match_streams(id, platform, url, account_name, account_avatar, is_official, platform_broadcast_id, created_at)'
      : 'id, home_team_name, away_team_name, home_sets_won, away_sets_won, max_sets, venue, competition_name, websocket_key, tracked_by_user_id, created_at')
    .order('created_at', { ascending: false });

  const userId = searchParams.get('userId');
  const home = searchParams.get('home');
  const away = searchParams.get('away');
  const limit = Math.min(parseInt(searchParams.get('limit') ?? '50', 10), 100);

  if (userId) query = query.eq('tracked_by_user_id', userId);
  if (home) query = query.ilike('home_team_name', `%${home}%`);
  if (away) query = query.ilike('away_team_name', `%${away}%`);
  if (fmvMatchId) query = query.eq('fmv_match_id', fmvMatchId);
  query = query.limit(fmvMatchId ? 1 : limit);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(data ?? []);
}

// ── POST /api/matches ─────────────────────────────────────────────────────────
// Authenticated. Creates a match record with set results and stats.

function flattenStats(stats: RawTeamStatsBody) {
  return {
    serve:            stats.serve,
    ace:              stats.ace,
    serve_error:      stats.serveError,
    reception:        stats.reception,
    reception_error:  stats.receptionError,
    dig:              stats.dig,
    dig_error:        stats.digError,
    attack:           stats.attack,
    attack_point:     stats.attackPoint,
    attack_error:     stats.attackError,
    block:            stats.block,
    block_point:      stats.blockPoint,
    block_out:        stats.blockOut,
    fault:            stats.fault,
  };
}

function validateBody(body: unknown): body is SaveMatchBody {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.homeTeamName === 'string' && b.homeTeamName.trim() !== '' &&
    typeof b.awayTeamName === 'string' && b.awayTeamName.trim() !== '' &&
    typeof b.homeSetsWon === 'number' &&
    typeof b.awaySetsWon === 'number' &&
    typeof b.maxSets === 'number' &&
    Array.isArray(b.setResults) &&
    b.homeStats !== null && typeof b.homeStats === 'object' &&
    b.awayStats !== null && typeof b.awayStats === 'object'
  );
}

export async function POST(req: NextRequest) {
  const supabase = await createApiClient(req);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!validateBody(body)) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  // Insert the match record
  const { data: match, error: matchError } = await supabase
    .from('saved_matches')
    .insert({
      tracked_by_user_id: user.id,
      home_team_name:     body.homeTeamName.trim(),
      away_team_name:     body.awayTeamName.trim(),
      home_sets_won:      body.homeSetsWon,
      away_sets_won:      body.awaySetsWon,
      max_sets:           body.maxSets,
      venue:              body.venue?.trim() || null,
      competition_name:   body.competitionName?.trim() || null,
      websocket_key:      body.websocketKey || null,
    })
    .select('id')
    .single();

  if (matchError) {
    return NextResponse.json({ error: matchError.message }, { status: 500 });
  }

  const matchId = match.id;

  // Insert set results (fire-and-forget errors — match record is the primary deliverable)
  if (body.setResults.length > 0) {
    const setRows = body.setResults.map(s => ({
      match_id:   matchId,
      set_number: s.setNumber,
      home_score: s.homeScore,
      away_score: s.awayScore,
    }));
    await supabase.from('set_results').insert(setRows);
  }

  // Insert per-team stats
  await supabase.from('match_stats').insert([
    { match_id: matchId, team_side: 'home', ...flattenStats(body.homeStats) },
    { match_id: matchId, team_side: 'away', ...flattenStats(body.awayStats) },
  ]);

  return NextResponse.json({ id: matchId }, { status: 201 });
}
