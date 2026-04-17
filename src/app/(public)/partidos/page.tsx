import { createClient } from '@/lib/supabase/server';
import { MatchCard } from '@/components/matches/MatchCard';
import { type SavedMatch } from '@/services/matches/types';

export const metadata = { title: 'Partidos — BaseVoley' };

async function fetchMatches(): Promise<SavedMatch[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('saved_matches')
    .select('id, home_team_name, away_team_name, home_sets_won, away_sets_won, max_sets, venue, competition_name, websocket_key, tracked_by_user_id, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  return (data ?? []) as SavedMatch[];
}

export default async function PartidosPage() {
  const matches = await fetchMatches();

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-8">Partidos</h1>

      {matches.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <p className="text-lg mb-2">No hay partidos registrados todavía.</p>
          <p className="text-sm">Los partidos aparecerán aquí cuando se guarden desde el Tracker.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(match => (
            <MatchCard key={match.id} match={match} />
          ))}
        </div>
      )}
    </div>
  );
}
