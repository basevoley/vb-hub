import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getValidYouTubeToken } from '@/lib/get-valid-youtube-token';
import { youtubeService } from '@/services/youtube';

interface RouteParams {
  params: Promise<{ id: string }>;
}

interface CreateStreamBody {
  accountId: string;
  scheduledAt: string;
  title: string;
  description: string;
  privacyStatus: 'public' | 'unlisted' | 'private';
  fmvMatchId?: string;
  homeTeamName?: string;
  awayTeamName?: string;
  competitionName?: string;
}

function validateBody(body: unknown): body is CreateStreamBody {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.accountId === 'string' && b.accountId.trim() !== '' &&
    typeof b.scheduledAt === 'string' && b.scheduledAt.trim() !== '' &&
    typeof b.title === 'string' && b.title.trim() !== '' &&
    typeof b.description === 'string' &&
    typeof b.privacyStatus === 'string' && ['public', 'unlisted', 'private'].includes(b.privacyStatus as string)
  );
}

// ── POST /api/matches/[id]/streams ────────────────────────────────────────────
// Creates a YouTube scheduled broadcast and saves it to match_streams.
// If id === 'new', a saved_matches placeholder is created (unplayed FMV match).

export async function POST(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!validateBody(body)) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  // Resolve or create the saved_matches row
  let matchId = id;

  if (id === 'new') {
    if (!body.homeTeamName || !body.awayTeamName) {
      return NextResponse.json({ error: 'homeTeamName and awayTeamName required for new match' }, { status: 400 });
    }

    // If we have an fmv_match_id, check for an existing placeholder first
    // to avoid duplicates. Partial unique indexes are not usable with
    // PostgREST's ON CONFLICT, so we do a manual select-then-insert.
    if (body.fmvMatchId) {
      const { data: existing } = await supabase
        .from('saved_matches')
        .select('id')
        .eq('fmv_match_id', body.fmvMatchId)
        .maybeSingle();

      if (existing) {
        matchId = existing.id;
      }
    }

    if (matchId === 'new') {
      const { data: placeholder, error: insertError } = await supabase
        .from('saved_matches')
        .insert({
          home_team_name:   body.homeTeamName.trim(),
          away_team_name:   body.awayTeamName.trim(),
          competition_name: body.competitionName?.trim() ?? null,
          fmv_match_id:     body.fmvMatchId ?? null,
          home_sets_won:    0,
          away_sets_won:    0,
          max_sets:         5,
        })
        .select('id')
        .single();

      if (insertError || !placeholder) {
        return NextResponse.json({ error: insertError?.message ?? 'Failed to create match' }, { status: 500 });
      }
      matchId = placeholder.id;
    }
  }

  // Get a valid access token (refreshes if needed)
  let accessToken: string;
  try {
    accessToken = await getValidYouTubeToken(body.accountId, user.id);
  } catch {
    return NextResponse.json({ error: 'YouTube account not found or token invalid' }, { status: 400 });
  }

  // Create the broadcast — do this before writing to DB
  let broadcast;
  try {
    broadcast = await youtubeService.createScheduledBroadcast(accessToken, {
      title:              body.title,
      description:        body.description,
      scheduledStartTime: body.scheduledAt,
      privacyStatus:      body.privacyStatus,
    });
  } catch (err) {
    const ytError = (err as { ytError?: unknown }).ytError;
    return NextResponse.json({ error: 'YouTube API error', detail: ytError }, { status: 502 });
  }

  // Fetch account info for the stream record
  const { data: account } = await supabase
    .from('user_connected_accounts')
    .select('account_name, account_avatar')
    .eq('id', body.accountId)
    .eq('user_id', user.id)
    .single();

  const { data: stream, error: streamError } = await supabase
    .from('match_streams')
    .insert({
      match_id:             matchId,
      platform:             'youtube',
      url:                  broadcast.watchUrl,
      account_name:         account?.account_name ?? null,
      account_avatar:       account?.account_avatar ?? null,
      is_official:          false,
      created_by_user_id:   user.id,
      platform_broadcast_id: broadcast.broadcastId,
      platform_stream_key:  broadcast.streamKey,
    })
    .select('id')
    .single();

  if (streamError) {
    return NextResponse.json({ error: streamError.message }, { status: 500 });
  }

  return NextResponse.json(
    { streamId: stream.id, matchId, watchUrl: broadcast.watchUrl, streamKey: broadcast.streamKey },
    { status: 201 },
  );
}
