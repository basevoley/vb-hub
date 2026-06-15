import Link from 'next/link';
import Image from 'next/image';
import type { EnrichedClasificacionRow, EnrichedPartido, GrupoBreadcrumb } from '@/services/canonical/types';
import { cn } from '@/lib/utils';
import { RemoveTeamButton } from './RemoveTeamButton';

interface Props {
  followed: { grupo_id: string | null; team_id: string; team_name: string };
  breadcrumb: GrupoBreadcrumb | null;
  myRow: EnrichedClasificacionRow | null;
  nextMatch: EnrichedPartido | null;
  lastMatch: EnrichedPartido | null;
}

function StatCell({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="text-center">
      <div className="text-lg font-bold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground uppercase tracking-wide">{label}</div>
    </div>
  );
}

function MatchRow({
  match,
  teamId,
  label,
}: {
  match: EnrichedPartido;
  teamId: string;
  label: string;
}) {
  const isLocal = match.equipo_local_id === teamId;
  const isVisitante = match.equipo_visitante_id === teamId;
  const played = match.estado === 'Jugado';

  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground mb-2">{label}</p>
      <div className="flex items-center gap-2 text-sm">
        <div className={cn('flex-1 flex items-center gap-2 min-w-0 justify-end', isLocal && 'font-semibold')}>
          {match.home_logo && (
            <Image src={match.home_logo} alt={match.home_nombre ?? ''} width={20} height={20} className="object-contain shrink-0" unoptimized />
          )}
          <span className="truncate">{match.home_nombre}</span>
        </div>

        <div className="shrink-0 text-center w-20">
          {played ? (
            <span className="font-bold tabular-nums">{match.sets_local} – {match.sets_visitante}</span>
          ) : (
            <div className="text-xs text-muted-foreground leading-tight">
              {match.fecha_real && (() => {
                const d = new Date(match.fecha_real);
                return (
                  <>
                    <div>{d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })}</div>
                    <div>{d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</div>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        <div className={cn('flex-1 flex items-center gap-2 min-w-0', isVisitante && 'font-semibold')}>
          {match.away_logo && (
            <Image src={match.away_logo} alt={match.away_nombre ?? ''} width={20} height={20} className="object-contain shrink-0" unoptimized />
          )}
          <span className="truncate">{match.away_nombre}</span>
        </div>
      </div>
    </div>
  );
}

export function FollowedTeamCard({ followed, breadcrumb, myRow, nextMatch, lastMatch }: Props) {
  return (
    <div className="rounded-lg border p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {myRow?.logo && (
              <Image src={myRow.logo} alt={followed.team_name} width={28} height={28} className="object-contain shrink-0" unoptimized />
            )}
            <h2 className="font-semibold text-base truncate">{followed.team_name}</h2>
          </div>
          {breadcrumb && (
            <p className="text-sm text-muted-foreground mt-0.5">
              {breadcrumb.competicion.nombre} · {breadcrumb.fase.nombre}
              {breadcrumb.grupo.nombre !== 'Unico' && ` · ${breadcrumb.grupo.nombre}`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {followed.grupo_id && (
            <Link
              href={`/ligas/${followed.grupo_id}`}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Ver clasificación →
            </Link>
          )}
          <RemoveTeamButton grupoId={followed.grupo_id} teamId={followed.team_id} />
        </div>
      </div>

      {/* Stats */}
      {myRow && (
        <div className="flex gap-6 py-2 border-y">
          <StatCell label="Pos" value={`#${myRow.posicion}`} />
          <StatCell label="Pts" value={myRow.puntos} />
          <StatCell label="J" value={myRow.jugados} />
          <StatCell label="G" value={myRow.ganados} />
          <StatCell label="P" value={myRow.perdidos} />
          <StatCell label="SF" value={myRow.sets_favor} />
          <StatCell label="SC" value={myRow.sets_contra} />
        </div>
      )}

      {/* Match */}
      {nextMatch && (
        <MatchRow match={nextMatch} teamId={followed.team_id} label="Próximo partido" />
      )}
      {!nextMatch && lastMatch && (
        <MatchRow match={lastMatch} teamId={followed.team_id} label="Último partido" />
      )}
    </div>
  );
}
