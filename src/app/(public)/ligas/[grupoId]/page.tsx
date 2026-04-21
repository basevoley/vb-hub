import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import {
  getDatosGrupo, getClasificacion, getJornadas,
  getJornadaActual, getPartidosByJornada,
} from '@/services/fmv/api';
import type { FmvPartido } from '@/services/fmv/types';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/server';
import { CreateBroadcastButton } from '@/components/matches/CreateBroadcastButton';
import { StreamCards } from '@/components/matches/StreamCards';
import type { MatchStream } from '@/services/matches/types';

interface Props {
  params: Promise<{ grupoId: string }>;
  searchParams: Promise<{ j?: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { grupoId } = await params;
  const grupo = await getDatosGrupo(grupoId).catch(() => null);
  if (!grupo) return { title: 'Grupo — BaseVoley' };
  return { title: `${grupo.competicion} · ${grupo.division} — BaseVoley` };
}

// ─── Standings ───────────────────────────────────────────────────────────────

function StandingsTable({ rows }: { rows: Awaited<ReturnType<typeof getClasificacion>> }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-muted-foreground text-xs uppercase tracking-wide">
            <th className="px-3 py-2 text-right w-8">#</th>
            <th className="px-3 py-2 text-left">Equipo</th>
            <th className="px-3 py-2 text-center">Pts</th>
            <th className="px-3 py-2 text-center">J</th>
            <th className="px-3 py-2 text-center">G</th>
            <th className="px-3 py-2 text-center">P</th>
            <th className="px-3 py-2 text-center hidden sm:table-cell">SF</th>
            <th className="px-3 py-2 text-center hidden sm:table-cell">SC</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id} className={cn('border-b last:border-0', i % 2 === 0 ? '' : 'bg-muted/20')}>
              <td className="px-3 py-2 text-right text-muted-foreground">{row.posicion}</td>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  {row.imagen && (
                    <Image
                      src={row.imagen}
                      alt={row.nombre}
                      width={20}
                      height={20}
                      className="object-contain shrink-0"
                      unoptimized
                    />
                  )}
                  <span className="truncate font-medium">{row.nombre}</span>
                </div>
              </td>
              <td className="px-3 py-2 text-center font-bold">{row.puntos}</td>
              <td className="px-3 py-2 text-center text-muted-foreground">{row.jugados}</td>
              <td className="px-3 py-2 text-center">{row.ganados}</td>
              <td className="px-3 py-2 text-center">{row.perdidos}</td>
              <td className="px-3 py-2 text-center hidden sm:table-cell text-muted-foreground">{row.sets_a_favor}</td>
              <td className="px-3 py-2 text-center hidden sm:table-cell text-muted-foreground">{row.sets_en_contra}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Match card ──────────────────────────────────────────────────────────────

function MatchCard({ match, grupoId, jornadaId, jornadaNumero, streams }: {
  match: FmvPartido;
  grupoId: string;
  jornadaId: string;
  jornadaNumero: string;
  streams: MatchStream[];
}) {
  const played = match.finalizado;
  const setsL = Number(match.sets_local);
  const setsV = Number(match.sets_visitante);

  const emitirHref = `/api/auth/tracker-launch`
    + `?grupoId=${encodeURIComponent(grupoId)}`
    + `&matchId=${match.id}`
    + `&jornadaId=${encodeURIComponent(jornadaId)}`
    + `&jornadaNumero=${encodeURIComponent(jornadaNumero)}`
    + `&home=${encodeURIComponent(match.equipo_local)}`
    + `&away=${encodeURIComponent(match.equipo_visitante)}`;

  return (
    <div className="rounded-md border p-3 text-sm">
      <div className="flex items-center gap-3">
        <div className="flex-1 flex items-center gap-2 min-w-0 justify-end">
          {match.img_local && (
            <Image src={match.img_local} alt={match.equipo_local} width={24} height={24} className="object-contain shrink-0" unoptimized />
          )}
          <span className={cn('truncate font-medium', played && setsL > setsV && 'text-foreground', played && setsL < setsV && 'text-muted-foreground')}>
            {match.equipo_local}
          </span>
        </div>

        <div className="shrink-0 text-center w-20">
          {played ? (
            <span className="font-bold tabular-nums">{setsL} – {setsV}</span>
          ) : (
            <div className="text-xs text-muted-foreground leading-tight">
              <div>{match.fecha}</div>
              <div>{match.hora}</div>
            </div>
          )}
        </div>

        <div className="flex-1 flex items-center gap-2 min-w-0">
          {match.img_visitante && (
            <Image src={match.img_visitante} alt={match.equipo_visitante} width={24} height={24} className="object-contain shrink-0" unoptimized />
          )}
          <span className={cn('truncate font-medium', played && setsV > setsL && 'text-foreground', played && setsV < setsL && 'text-muted-foreground')}>
            {match.equipo_visitante}
          </span>
        </div>
      </div>

      {!played && (
        <div className="mt-2 space-y-2">
          {streams.length > 0 && <StreamCards streams={streams} />}
          <div className="flex items-center justify-end gap-3">
            <Link
              href={emitirHref}
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
            >
              Emitir
            </Link>
            <CreateBroadcastButton
              matchId="new"
              homeTeamName={match.equipo_local}
              awayTeamName={match.equipo_visitante}
              competitionName={null}
              scheduledDate={match.fecha && match.hora ? `${match.fecha}T${match.hora}` : null}
              fmvContext={{ fmvMatchId: String(match.id) }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default async function GrupoPage({ params, searchParams }: Props) {
  const { grupoId } = await params;
  const { j: jornadaIdParam } = await searchParams;

  const [grupoData, clasificacion, jornadas] = await Promise.all([
    getDatosGrupo(grupoId).catch(() => null),
    getClasificacion(grupoId).catch(() => []),
    getJornadas(grupoId).catch(() => []),
  ]);

  if (!grupoData) notFound();

  // Determine which jornada to show
  let activeJornadaId = jornadaIdParam ?? null;
  if (!activeJornadaId) {
    const actual = await getJornadaActual(grupoId).catch(() => null);
    activeJornadaId = actual ? String(actual.id) : (jornadas[0] ? String(jornadas[0].id) : null);
  }

  const partidos = activeJornadaId
    ? await getPartidosByJornada(activeJornadaId).catch(() => [])
    : [];

  const activeJornada = jornadas.find(j => String(j.id) === activeJornadaId);

  // Fetch streams for unplayed matches in this jornada
  const unplayedFmvIds = partidos
    .filter(m => !m.finalizado)
    .map(m => String(m.id));

  const streamsMap = new Map<string, MatchStream[]>();
  if (unplayedFmvIds.length > 0) {
    const supabase = await createClient();
    const { data: rows } = await supabase
      .from('saved_matches')
      .select('fmv_match_id, match_streams(id, platform, url, account_name, account_avatar, is_official, platform_broadcast_id, created_at)')
      .in('fmv_match_id', unplayedFmvIds)
      .not('fmv_match_id', 'is', null);

    if (rows) {
      for (const row of rows) {
        if (row.fmv_match_id && Array.isArray(row.match_streams)) {
          streamsMap.set(row.fmv_match_id, row.match_streams as MatchStream[]);
        }
      }
    }
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-muted-foreground mb-1 flex flex-wrap gap-1">
        <Link href="/ligas" className="hover:underline">Ligas</Link>
        <span>/</span>
        <span>{grupoData.competicion}</span>
        <span>/</span>
        <span>{grupoData.division}</span>
        {grupoData.fase !== 'Grupos' && <><span>/</span><span>{grupoData.fase}</span></>}
        {grupoData.nombre !== 'Unico' && <><span>/</span><span>{grupoData.nombre}</span></>}
      </nav>

      <h1 className="text-2xl font-bold tracking-tight mb-6">
        {grupoData.competicion} · {grupoData.division}
      </h1>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        {/* Standings */}
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">
            Clasificación
          </h2>
          {clasificacion.length > 0
            ? <StandingsTable rows={clasificacion} />
            : <p className="text-muted-foreground text-sm">Sin datos de clasificación.</p>
          }
        </section>

        {/* Jornada */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {activeJornada ? `Jornada ${activeJornada.numero}` : 'Jornada'}
            </h2>
            {activeJornada && (
              <span className="text-xs text-muted-foreground">{activeJornada.fecha}</span>
            )}
          </div>

          {/* Jornada navigation */}
          {jornadas.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-4">
              {jornadas.map(j => (
                <Link
                  key={j.id}
                  href={`/ligas/${grupoId}?j=${j.id}`}
                  className={cn(
                    'px-2 py-0.5 rounded text-xs font-medium border transition-colors',
                    String(j.id) === activeJornadaId
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border text-muted-foreground hover:border-foreground hover:text-foreground',
                  )}
                >
                  {j.numero}
                </Link>
              ))}
            </div>
          )}

          {/* Matches */}
          <div className="flex flex-col gap-2">
            {partidos.length > 0
              ? partidos.map(m => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    grupoId={grupoId}
                    jornadaId={activeJornadaId!}
                    jornadaNumero={activeJornada?.numero ?? ''}
                    streams={streamsMap.get(String(m.id)) ?? []}
                  />
                ))
              : <p className="text-muted-foreground text-sm">Sin partidos para esta jornada.</p>
            }
          </div>
        </section>
      </div>
    </div>
  );
}
