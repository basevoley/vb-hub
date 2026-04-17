import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { MatchScoreTable } from '@/components/matches/MatchScoreTable';
import { MatchStatsTable } from '@/components/matches/MatchStatsTable';
import { LiveScoreWidget } from '@/components/matches/LiveScoreWidget';
import { type SavedMatchDetail } from '@/services/matches/types';

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from('saved_matches')
    .select('home_team_name, away_team_name')
    .eq('id', id)
    .single();

  if (!data) return { title: 'Partido — BaseVoley' };
  return { title: `${data.home_team_name} vs ${data.away_team_name} — BaseVoley` };
}

async function fetchMatch(id: string): Promise<SavedMatchDetail | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('saved_matches')
    .select('*, set_results(*), match_stats(*), match_streams(*)')
    .eq('id', id)
    .single();
  return (data as SavedMatchDetail) ?? null;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

export default async function PartidoDetailPage({ params }: Props) {
  const { id } = await params;
  const match = await fetchMatch(id);

  if (!match) notFound();

  const socketServerUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3005';
  const overlayUrl = process.env.NEXT_PUBLIC_OVERLAY_URL ?? 'http://localhost:3001';
  const trackerLaunchUrl = `/api/auth/tracker-launch?home=${encodeURIComponent(match.home_team_name)}&away=${encodeURIComponent(match.away_team_name)}`;
  const spectatorUrl = match.websocket_key ? `${overlayUrl}/live?key=${match.websocket_key}` : null;

  return (
    <div className="container mx-auto px-4 py-10 max-w-3xl">
      {/* Back */}
      <Link href="/partidos" className="text-sm text-muted-foreground hover:text-foreground mb-6 inline-block">
        ← Partidos
      </Link>

      {/* Live score widget — only renders if tracker is active */}
      {match.websocket_key && (
        <div className="mb-6">
          <LiveScoreWidget
            websocketKey={match.websocket_key}
            socketServerUrl={socketServerUrl}
            homeTeamName={match.home_team_name}
            awayTeamName={match.away_team_name}
          />
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        {match.competition_name && (
          <p className="text-sm text-muted-foreground mb-1">{match.competition_name}</p>
        )}
        <h1 className="text-2xl font-bold tracking-tight">
          {match.home_team_name} vs {match.away_team_name}
        </h1>
        <p className="text-muted-foreground mt-1 capitalize">{formatDate(match.created_at)}</p>
        {match.venue && <p className="text-sm text-muted-foreground">{match.venue}</p>}
      </div>

      {/* Set scores */}
      {match.set_results.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold mb-3">Resultado</h2>
          <div className="rounded-lg border bg-card p-4">
            <MatchScoreTable
              homeTeamName={match.home_team_name}
              awayTeamName={match.away_team_name}
              setResults={match.set_results}
              homeSetsWon={match.home_sets_won}
              awaySetsWon={match.away_sets_won}
            />
          </div>
        </section>
      )}

      {/* Stats */}
      {match.match_stats.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold mb-3">Estadísticas</h2>
          <div className="rounded-lg border bg-card p-4">
            <MatchStatsTable
              homeTeamName={match.home_team_name}
              awayTeamName={match.away_team_name}
              stats={match.match_stats}
            />
          </div>
        </section>
      )}

      {/* Actions */}
      <section className="flex flex-wrap gap-3">
        {spectatorUrl && (
          <a
            href={spectatorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
          >
            Ver retransmisión
          </a>
        )}
        <Link
          href={trackerLaunchUrl}
          className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          Emitir este partido
        </Link>
      </section>
    </div>
  );
}
