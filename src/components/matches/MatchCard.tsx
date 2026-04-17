import Link from 'next/link';
import { type SavedMatch } from '@/services/matches/types';

interface Props {
  match: SavedMatch;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function MatchCard({ match }: Props) {
  const homeWon = match.home_sets_won > match.away_sets_won;
  const awayWon = match.away_sets_won > match.home_sets_won;

  return (
    <Link
      href={`/partidos/${match.id}`}
      className="block rounded-lg border bg-card p-4 hover:bg-accent/50 transition-colors"
    >
      {match.competition_name && (
        <p className="text-xs text-muted-foreground mb-2 truncate">{match.competition_name}</p>
      )}

      <div className="flex items-center justify-between gap-4">
        {/* Home team */}
        <span className={`flex-1 text-sm font-medium truncate ${homeWon ? 'text-foreground' : 'text-muted-foreground'}`}>
          {match.home_team_name}
        </span>

        {/* Score */}
        <div className="shrink-0 flex items-center gap-1 text-lg font-bold tabular-nums">
          <span className={homeWon ? 'text-foreground' : 'text-muted-foreground'}>{match.home_sets_won}</span>
          <span className="text-muted-foreground mx-1">–</span>
          <span className={awayWon ? 'text-foreground' : 'text-muted-foreground'}>{match.away_sets_won}</span>
        </div>

        {/* Away team */}
        <span className={`flex-1 text-right text-sm font-medium truncate ${awayWon ? 'text-foreground' : 'text-muted-foreground'}`}>
          {match.away_team_name}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
        <span>{formatDate(match.created_at)}</span>
        {match.venue && <span className="truncate">{match.venue}</span>}
      </div>
    </Link>
  );
}
