import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import {
  getClasificacion, getClasificacionAtJornada, getJornadas,
  getJornadaActual, getPartidosByJornada,
} from '@/services/canonical/queries';
import { STANDARD_CATEGORIES } from '@/services/canonical/categories';
import type { EnrichedClasificacionRow, EnrichedPartido, Jornada } from '@/services/canonical/types';
import { cn } from '@/lib/utils';
import { CreateBroadcastButton } from '@/components/matches/CreateBroadcastButton';
import { StreamCards } from '@/components/matches/StreamCards';
import type { MatchStream } from '@/services/matches/types';

interface Props {
  params: Promise<{ grupoId: string }>;
  searchParams: Promise<{ j?: string }>;
}

// Enriched grupo shape: grupo + fase name + competicion name + federation name
interface GrupoMeta {
  nombre: string;
  fase: string;
  competicion: string;
  division: string; // fase nombre acts as division in the old model
  federacion: string;
  categoria: string;
}

async function getGrupoMeta(supabase: SupabaseClient, grupoId: string): Promise<GrupoMeta | null> {
  const { data } = await supabase
    .from('grupos')
    .select('nombre, fase:fases(nombre, competicion:competiciones(nombre, categoria:categorias(nombre), federacion:federaciones(nombre)))')
    .eq('id', grupoId)
    .single();
  if (!data) return null;
  const fase = Array.isArray(data.fase) ? data.fase[0] : data.fase;
  if (!fase) return null;
  const competicion = Array.isArray(fase.competicion) ? fase.competicion[0] : fase.competicion;
  const federacion = competicion
    ? (Array.isArray(competicion.federacion) ? competicion.federacion[0] : competicion.federacion)
    : null;
  const categoria = competicion
    ? (Array.isArray(competicion.categoria) ? competicion.categoria[0] : competicion.categoria)
    : null;
  return {
    nombre: data.nombre as string,
    fase: fase.nombre as string,
    division: fase.nombre as string,
    competicion: (competicion?.nombre ?? '') as string,
    federacion: (federacion?.nombre ?? '') as string,
    categoria: (categoria?.nombre ?? '') as string,
  };
}

export async function generateMetadata({ params }: Props) {
  const { grupoId } = await params;
  const supabase = await createClient();
  const meta = await getGrupoMeta(supabase, grupoId).catch(() => null);
  if (!meta) return { title: 'Grupo — BaseVoley' };
  return { title: `${meta.competicion} · ${meta.division} — BaseVoley` };
}

// ─── Standings ───────────────────────────────────────────────────────────────

function StandingsTable({
  rows,
  prevPositionMap,
}: {
  rows: EnrichedClasificacionRow[];
  prevPositionMap?: Map<string, number>;
}) {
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
          {rows.map((row, i) => {
            const prev = prevPositionMap?.get(row.equipo_id);
            const indicator = prevPositionMap !== undefined && prev !== undefined && prev !== row.posicion
              ? prev > row.posicion
                ? <span className="ml-0.5 text-xs text-green-500">▲</span>
                : <span className="ml-0.5 text-xs text-red-500">▼</span>
              : null;

            return (
              <tr key={row.id} className={cn('border-b last:border-0', i % 2 === 0 ? '' : 'bg-muted/20')}>
                <td className="px-3 py-2 text-right text-muted-foreground whitespace-nowrap">
                  <span>{row.posicion}</span>
                  {indicator}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {row.logo && (
                      <Image
                        src={row.logo}
                        alt={row.equipo_nombre}
                        width={20}
                        height={20}
                        className="object-contain shrink-0"
                        unoptimized
                      />
                    )}
                    <span className="truncate font-medium">{row.equipo_nombre}</span>
                  </div>
                </td>
                <td className="px-3 py-2 text-center font-bold">{row.puntos}</td>
                <td className="px-3 py-2 text-center text-muted-foreground">{row.jugados}</td>
                <td className="px-3 py-2 text-center">{row.ganados}</td>
                <td className="px-3 py-2 text-center">{row.perdidos}</td>
                <td className="px-3 py-2 text-center hidden sm:table-cell text-muted-foreground">{row.sets_favor}</td>
                <td className="px-3 py-2 text-center hidden sm:table-cell text-muted-foreground">{row.sets_contra}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Match card ──────────────────────────────────────────────────────────────

function MatchCard({ match, grupoId, jornadaId, jornadaNumero, streams, isLive, statsId }: {
  match: EnrichedPartido;
  grupoId: string;
  jornadaId: string;
  jornadaNumero: number;
  streams: MatchStream[];
  isLive: boolean;
  statsId: string | null;
}) {
  const played = match.estado === 'Jugado';
  const postponed = match.estado === 'Aplazado';
  const suspended = match.estado === 'Suspendido';
  const setsL = match.sets_local ?? 0;
  const setsV = match.sets_visitante ?? 0;

  // Parse fecha/hora from fecha_real (ISO timestamp)
  let fechaDisplay = '';
  let horaDisplay = '';
  if (match.fecha_real) {
    const d = new Date(match.fecha_real);
    fechaDisplay = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    horaDisplay = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  const homeNombre = match.home_nombre ?? '';
  const awayNombre = match.away_nombre ?? '';

  const emitirHref = `/api/auth/tracker-launch`
    + `?grupoId=${encodeURIComponent(grupoId)}`
    + `&matchId=${match.id}`
    + `&jornadaId=${encodeURIComponent(jornadaId)}`
    + `&jornadaNumero=${encodeURIComponent(jornadaNumero)}`
    + `&home=${encodeURIComponent(homeNombre)}`
    + `&away=${encodeURIComponent(awayNombre)}`;

  return (
    <div className="rounded-md border p-3 text-sm">
      <div className="flex items-center gap-3">
        <div className="flex-1 flex items-center gap-2 min-w-0 justify-end">
          {match.home_logo && (
            <Image src={match.home_logo} alt={homeNombre} width={24} height={24} className="object-contain shrink-0" unoptimized />
          )}
          <span className={cn('truncate font-medium', played && setsL > setsV && 'text-foreground', played && setsL < setsV && 'text-muted-foreground')}>
            {homeNombre}
          </span>
        </div>

        <div className="shrink-0 text-center w-20">
          {isLive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-2 py-0.5 text-xs font-semibold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              EN VIVO
            </span>
          ) : played ? (
            <span className="font-bold tabular-nums">{setsL} – {setsV}</span>
          ) : postponed ? (
            <span className="text-xs font-medium text-amber-500">Aplazado</span>
          ) : suspended ? (
            <span className="text-xs font-medium text-muted-foreground">Suspendido</span>
          ) : (
            <div className="text-xs text-muted-foreground leading-tight">
              <div>{fechaDisplay}</div>
              <div>{horaDisplay}</div>
            </div>
          )}
        </div>

        <div className="flex-1 flex items-center gap-2 min-w-0">
          {match.away_logo && (
            <Image src={match.away_logo} alt={awayNombre} width={24} height={24} className="object-contain shrink-0" unoptimized />
          )}
          <span className={cn('truncate font-medium', played && setsV > setsL && 'text-foreground', played && setsV < setsL && 'text-muted-foreground')}>
            {awayNombre}
          </span>
        </div>
      </div>

      {(fechaDisplay || match.pabellon) && (
        <div className="mt-2 text-xs text-muted-foreground flex flex-wrap gap-x-3">
          {fechaDisplay && <span>{fechaDisplay}{horaDisplay && ` · ${horaDisplay}`}</span>}
          {match.pabellon && <span>{match.pabellon}</span>}
        </div>
      )}

      {(streams.length > 0 || isLive || statsId || match.estado === 'Programado') && (
        <div className="mt-2 space-y-2">
          {streams.length > 0 && <StreamCards streams={streams} />}
          <div className="flex items-center justify-end gap-3">
            {statsId && played && (
              <Link
                href={`/partidos/${statsId}`}
                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
              >
                Ver estadísticas
              </Link>
            )}
            {match.estado === 'Programado' && (
              <>
                <Link
                  href={emitirHref}
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
                >
                  Emitir
                </Link>
                <CreateBroadcastButton
                  matchId="new"
                  homeTeamName={homeNombre}
                  awayTeamName={awayNombre}
                  competitionName={null}
                  scheduledDate={match.fecha_real ?? null}
                />
              </>
            )}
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

  const supabase = await createClient();

  const [grupoMeta, jornadas] = await Promise.all([
    getGrupoMeta(supabase, grupoId).catch(() => null),
    getJornadas(supabase, grupoId).catch(() => []),
  ]);

  if (!grupoMeta) notFound();

  // Determine which jornada to show
  let activeJornadaId = jornadaIdParam ?? null;
  if (!activeJornadaId) {
    const actual = await getJornadaActual(supabase, grupoId).catch(() => null);
    activeJornadaId = actual?.id ?? (jornadas[0]?.id ?? null);
  }

  const activeJornada: Jornada | undefined = jornadas.find(j => j.id === activeJornadaId);
  const latestJornada = jornadas[jornadas.length - 1];
  const isLatestJornada = !activeJornada || activeJornadaId === latestJornada?.id;
  const isFlat2 = !STANDARD_CATEGORIES.has(grupoMeta.categoria);

  // Previous jornada: highest numero strictly less than active (handles non-contiguous numbers)
  const prevJornada = activeJornada
    ? (jornadas.filter(j => j.numero < activeJornada.numero).at(-1) ?? null)
    : null;

  const [clasificacion, prevClasificacion, partidos] = await Promise.all([
    isLatestJornada
      ? getClasificacion(supabase, grupoId).catch(() => [])
      : getClasificacionAtJornada(supabase, grupoId, activeJornada!.numero, isFlat2).catch(() => []),
    prevJornada
      ? getClasificacionAtJornada(supabase, grupoId, prevJornada.numero, isFlat2).catch(() => [])
      : Promise.resolve([] as EnrichedClasificacionRow[]),
    activeJornadaId
      ? getPartidosByJornada(supabase, activeJornadaId).catch(() => [])
      : Promise.resolve([] as EnrichedPartido[]),
  ]);

  const prevPositionMap = new Map<string, number>(
    prevClasificacion.map(r => [r.equipo_id, r.posicion]),
  );

  // Fetch tracked_fixtures for ALL matches in this jornada via canonical partido_id
  const allPartidoIds = partidos.map(m => m.id);

  const streamsMap = new Map<string, MatchStream[]>();
  const liveMap = new Map<string, boolean>();
  const statsMap = new Map<string, string>(); // partido_id → tracked_fixture id

  if (allPartidoIds.length > 0) {
    const { data: rows } = await supabase
      .from('tracked_fixtures')
      .select('id, partido_id, match_phase, match_streams(id, platform, url, account_name, account_avatar, is_official, platform_broadcast_id, created_at)')
      .in('partido_id', allPartidoIds)
      .not('partido_id', 'is', null);

    if (rows) {
      for (const row of rows) {
        if (!row.partido_id) continue;
        if (Array.isArray(row.match_streams) && row.match_streams.length > 0) {
          streamsMap.set(row.partido_id, row.match_streams as MatchStream[]);
        }
        if (row.match_phase !== 'ended') {
          liveMap.set(row.partido_id, true);
        }
        if (row.match_phase === 'ended') {
          statsMap.set(row.partido_id, row.id);
        }
      }
    }
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-muted-foreground mb-1 flex flex-wrap gap-1">
        <Link href="/ligas" className="hover:underline">Competiciones federadas</Link>
        {grupoMeta.federacion && <><span>/</span><span>{grupoMeta.federacion}</span></>}
        <span>/</span>
        <span>{grupoMeta.competicion}</span>
        {grupoMeta.fase !== 'Grupos' && <><span>/</span><span>{grupoMeta.fase}</span></>}
        {grupoMeta.nombre !== 'Unico' && <><span>/</span><span>{grupoMeta.nombre}</span></>}
      </nav>

      <h1 className="text-2xl font-bold tracking-tight mb-6">
        {grupoMeta.competicion} · {grupoMeta.division}
      </h1>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        {/* Standings */}
        <section>
          <div className="flex items-baseline gap-3 mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Clasificación
            </h2>
            {!isLatestJornada && activeJornada && (
              <span className="text-xs text-muted-foreground">
                tras jornada {activeJornada.numero}
              </span>
            )}
          </div>
          {clasificacion.length > 0
            ? <StandingsTable rows={clasificacion} prevPositionMap={prevPositionMap} />
            : <p className="text-muted-foreground text-sm">Aún no hay resultados para esta jornada.</p>
          }
        </section>

        {/* Jornada */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {activeJornada ? `Jornada ${activeJornada.numero}` : 'Jornada'}
            </h2>
            {activeJornada && (
              <span className="text-xs text-muted-foreground">{activeJornada.fecha_teorica ?? ''}</span>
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
                    j.id === activeJornadaId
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
                    jornadaNumero={activeJornada?.numero ?? 0}
                    streams={streamsMap.get(m.id) ?? []}
                    isLive={liveMap.has(m.id)}
                    statsId={statsMap.get(m.id) ?? null}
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
