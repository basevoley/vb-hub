'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useTeamCascade } from '@/hooks/useTeamCascade';
import { CascadeSelects } from '@/components/team-cascade/CascadeSelects';
import type { FmvCompeticion, FmvClasificacion } from '@/services/fmv/types';
import { cn } from '@/lib/utils';

interface Props {
  initialCompeticiones: FmvCompeticion[];
  redirectTo?: string;
  onSaved?: (grupoId: string, teamId: string, teamName: string) => void;
}

export function TeamPicker({ initialCompeticiones, redirectTo = '/inicio', onSaved }: Props) {
  const router = useRouter();
  const cascade = useTeamCascade();
  const { grupoId, clasificacion, clsStatus } = cascade;

  const [saving, setSaving] = useState(false);
  const [savedTeamId, setSavedTeamId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  const selectTeam = async (team: FmvClasificacion) => {
    setSaving(true);
    setSaveError('');
    const res = await fetch('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grupoId, teamId: team.club_Id, teamName: team.nombre }),
    });
    setSaving(false);
    if (!res.ok) {
      setSaveError('No se pudo guardar el equipo. Inténtalo de nuevo.');
      return;
    }
    setSavedTeamId(team.club_Id);
    onSaved?.(grupoId, team.club_Id, team.nombre);
    if (redirectTo) router.push(redirectTo);
  };

  return (
    <div className="space-y-6">
      <CascadeSelects competiciones={initialCompeticiones} cascade={cascade} />

      {grupoId && (
        <div>
          {clsStatus === 'loading' && (
            <p className="text-sm text-muted-foreground">Cargando equipos…</p>
          )}
          {clsStatus === 'error' && (
            <p className="text-sm text-destructive">Error al cargar los equipos.</p>
          )}
          {clsStatus === 'idle' && clasificacion.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground mb-3">Selecciona tu equipo:</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {clasificacion.map(row => {
                  const isJustSaved = savedTeamId === row.club_Id;
                  return (
                    <button
                      key={row.id}
                      onClick={() => selectTeam(row)}
                      disabled={saving}
                      className={cn(
                        'flex items-center gap-3 rounded-md border px-4 py-3 text-left text-sm transition-colors',
                        isJustSaved
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'hover:border-foreground hover:bg-muted/50',
                        saving && 'opacity-50 cursor-not-allowed',
                      )}
                    >
                      {row.imagen && (
                        <Image
                          src={row.imagen}
                          alt={row.nombre}
                          width={28}
                          height={28}
                          className="object-contain shrink-0"
                          unoptimized
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-medium truncate block">{row.nombre}</span>
                        <span className="text-xs text-muted-foreground">
                          #{row.posicion} · {row.puntos} pts
                        </span>
                      </div>
                      {isJustSaved && (
                        <span className="text-xs font-medium text-primary shrink-0">✓ Añadido</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {saveError && <p className="text-sm text-destructive mt-2">{saveError}</p>}
        </div>
      )}
    </div>
  );
}
