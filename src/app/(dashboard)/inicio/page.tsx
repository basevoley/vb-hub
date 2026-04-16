import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import {
  getDatosGrupo, getClasificacion,
  getJornadaProxima, getJornadaActual, getPartidosByJornada,
} from '@/services/fmv/api';
import type { FmvPartido } from '@/services/fmv/types';
import { FollowedTeamCard } from '@/components/dashboard/FollowedTeamCard';

export const metadata = { title: 'Mi espacio — BaseVoley' };

interface FollowedTeam {
  id: string;
  grupo_id: string;
  team_id: string;
  team_name: string;
}

async function fetchTeamData(ft: FollowedTeam) {
  const [grupoData, clasificacion, proximaJornada] = await Promise.all([
    getDatosGrupo(ft.grupo_id).catch(() => null),
    getClasificacion(ft.grupo_id).catch(() => []),
    getJornadaProxima(ft.grupo_id).catch(() => null),
  ]);

  const myRow = clasificacion.find(r => r.club_Id === ft.team_id) ?? null;

  let nextMatch: FmvPartido | null = null;
  let lastMatch: FmvPartido | null = null;

  if (proximaJornada) {
    const partidos = await getPartidosByJornada(String(proximaJornada.id)).catch(() => []);
    nextMatch = partidos.find(
      p => p.clubLocalId === ft.team_id || p.clubVisitanteId === ft.team_id,
    ) ?? null;
  }

  if (!nextMatch) {
    const actualJornada = await getJornadaActual(ft.grupo_id).catch(() => null);
    if (actualJornada) {
      const partidos = await getPartidosByJornada(String(actualJornada.id)).catch(() => []);
      lastMatch = partidos.find(
        p => p.clubLocalId === ft.team_id || p.clubVisitanteId === ft.team_id,
      ) ?? null;
    }
  }

  return { followed: ft, grupoData, myRow, nextMatch, lastMatch };
}

export default async function InicioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: followedTeams } = await supabase
    .from('user_followed_teams')
    .select('*')
    .order('created_at') as { data: FollowedTeam[] | null };

  const teams = followedTeams ?? [];

  const teamData = teams.length > 0
    ? await Promise.all(teams.map(fetchTeamData))
    : [];

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Mi espacio</h1>
        {teams.length > 0 && (
          <Link
            href="/onboarding"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            + Añadir equipo
          </Link>
        )}
      </div>

      {teams.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <p className="text-muted-foreground mb-4">
            Aún no sigues ningún equipo.
          </p>
          <Link
            href="/onboarding"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Elegir mi equipo
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {teamData.map(td => (
            <FollowedTeamCard
              key={`${td.followed.grupo_id}-${td.followed.team_id}`}
              {...td}
            />
          ))}
        </div>
      )}

      {user && (
        <p className="mt-8 text-xs text-muted-foreground">
          {user.email}
        </p>
      )}
    </div>
  );
}
