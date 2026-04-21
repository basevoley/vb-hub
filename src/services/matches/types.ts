// ── Shared types for the saved_matches / set_results / match_stats tables ────

export interface SavedMatch {
  id: string;
  tracked_by_user_id: string | null;
  home_team_name: string;
  away_team_name: string;
  home_sets_won: number;
  away_sets_won: number;
  max_sets: number;
  venue: string | null;
  competition_name: string | null;
  websocket_key: string | null;
  created_at: string;
}

export interface SetResult {
  id: string;
  match_id: string;
  set_number: number;
  home_score: number;
  away_score: number;
}

export interface MatchStats {
  id: string;
  match_id: string;
  team_side: 'home' | 'away';
  serve: number;
  ace: number;
  serve_error: number;
  reception: number;
  reception_error: number;
  dig: number;
  dig_error: number;
  attack: number;
  attack_point: number;
  attack_error: number;
  block: number;
  block_point: number;
  block_out: number;
  fault: number;
}

export interface MatchStream {
  id: string;
  match_id: string;
  platform: string;
  url: string;
  account_name: string | null;
  account_avatar: string | null;
  is_official: boolean;
  created_by_user_id: string | null;
  platform_broadcast_id: string | null;
  platform_stream_key: string | null;
  created_at: string;
}

export interface SavedMatchDetail extends SavedMatch {
  set_results: SetResult[];
  match_stats: MatchStats[];
  match_streams: MatchStream[];
}

// ── Request body shape sent by the tracker ───────────────────────────────────

export interface RawTeamStatsBody {
  serve: number;
  ace: number;
  serveError: number;
  reception: number;
  receptionError: number;
  dig: number;
  digError: number;
  attack: number;
  attackPoint: number;
  attackError: number;
  block: number;
  blockPoint: number;
  blockOut: number;
  fault: number;
}

export interface SaveMatchBody {
  homeTeamName: string;
  awayTeamName: string;
  homeSetsWon: number;
  awaySetsWon: number;
  maxSets: number;
  venue?: string;
  competitionName?: string;
  websocketKey?: string;
  setResults: Array<{ setNumber: number; homeScore: number; awayScore: number }>;
  homeStats: RawTeamStatsBody;
  awayStats: RawTeamStatsBody;
}
