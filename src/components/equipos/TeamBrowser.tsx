'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useTeamCascade } from '@/hooks/useTeamCascade';
import { CascadeSelects } from '@/components/team-cascade/CascadeSelects';
import type { FmvCompeticion } from '@/services/fmv/types';

interface Props {
  initialCompeticiones: FmvCompeticion[];
}

export function TeamBrowser({ initialCompeticiones }: Props) {
  const router = useRouter();
  const cascade = useTeamCascade();
  const { grupoId, clasificacion, clsStatus } = cascade;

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
            <div className="grid gap-2 sm:grid-cols-2">
              {clasificacion.map(row => (
                <button
                  key={row.id}
                  onClick={() => router.push(`/ligas/${grupoId}`)}
                  className="flex items-center gap-3 rounded-md border px-4 py-3 text-left text-sm hover:border-foreground hover:bg-muted/50 transition-colors"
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
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
