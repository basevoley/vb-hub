import Link from 'next/link';
import Image from 'next/image';
import type { FmvGrupoData, FmvClasificacion, FmvPartido } from '@/services/fmv/types';
import { cn } from '@/lib/utils';
import { RemoveTeamButton } from './RemoveTeamButton';

interface Props {
  followed: { grupo_id: string; team_id: string; team_name: string };
  grupoData: FmvGrupoData | null;
  myRow: FmvClasificacion | null;
  nextMatch: FmvPartido | null;
  lastMatch: FmvPartido | null;
}

function StatCell({ label, value }: { label: string; value: string }) {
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
  match: FmvPartido;
  teamId: string;
  label: string;
}) {
  const isLocal = match.clubLocalId === teamId;
  const isVisitante = match.clubVisitanteId === teamId;
  const played = match.finalizado;
  const setsL = Number(match.sets_local);
  const setsV = Number(match.sets_visitante);

  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground mb-2">{label}</p>
      <div className="flex items-center gap-2 text-sm">
        <div className={cn('flex-1 flex items-center gap-2 min-w-0 justify-end', isLocal && 'font-semibold')}>
          {match.img_local && (
            <Image src={match.img_local} alt={match.equipo_local} width={20} height={20} className="object-contain shrink-0" unoptimized />
          )}
          <span className="truncate">{match.equipo_local}</span>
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

        <div className={cn('flex-1 flex items-center gap-2 min-w-0', isVisitante && 'font-semibold')}>
          {match.img_visitante && (
            <Image src={match.img_visitante} alt={match.equipo_visitante} width={20} height={20} className="object-contain shrink-0" unoptimized />
          )}
          <span className="truncate">{match.equipo_visitante}</span>
        </div>
      </div>
    </div>
  );
}

export function FollowedTeamCard({ followed, grupoData, myRow, nextMatch, lastMatch }: Props) {
  return (
    <div className="rounded-lg border p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {myRow?.imagen && (
              <Image src={myRow.imagen} alt={followed.team_name} width={28} height={28} className="object-contain shrink-0" unoptimized />
            )}
            <h2 className="font-semibold text-base truncate">{followed.team_name}</h2>
          </div>
          {grupoData && (
            <p className="text-sm text-muted-foreground mt-0.5">
              {grupoData.competicion} · {grupoData.division}
              {grupoData.nombre !== 'Unico' && ` · ${grupoData.nombre}`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={`/ligas/${followed.grupo_id}`}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Ver clasificación →
          </Link>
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
          <StatCell label="SF" value={myRow.sets_a_favor} />
          <StatCell label="SC" value={myRow.sets_en_contra} />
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
