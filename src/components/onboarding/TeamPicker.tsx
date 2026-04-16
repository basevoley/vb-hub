'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import type { FmvCompeticion, FmvDivision, FmvFase, FmvGrupo, FmvClasificacion } from '@/services/fmv/types';
import { cn } from '@/lib/utils';

type Status = 'idle' | 'loading' | 'error';

function Select({
  label,
  value,
  options,
  status,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  status: Status;
  onChange: (id: string) => void;
  placeholder: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </label>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={status === 'loading' || options.length === 0}
        className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <option value="">{status === 'loading' ? 'Cargando…' : placeholder}</option>
        {options.map(o => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

interface Props {
  initialCompeticiones: FmvCompeticion[];
  /** When provided, save + redirect; when omitted, only POST and call onSaved */
  redirectTo?: string;
  onSaved?: (grupoId: string, teamId: string, teamName: string) => void;
}

export function TeamPicker({ initialCompeticiones, redirectTo = '/inicio', onSaved }: Props) {
  const router = useRouter();

  const [competicionId, setCompeticionId] = useState('');
  const [divisiones, setDivisiones] = useState<FmvDivision[]>([]);
  const [divisionId, setDivisionId] = useState('');
  const [divStatus, setDivStatus] = useState<Status>('idle');

  const [fases, setFases] = useState<FmvFase[]>([]);
  const [faseId, setFaseId] = useState('');
  const [faseStatus, setFaseStatus] = useState<Status>('idle');

  const [grupos, setGrupos] = useState<FmvGrupo[]>([]);
  const [grupoId, setGrupoId] = useState('');
  const [grupoStatus, setGrupoStatus] = useState<Status>('idle');

  const [clasificacion, setClasificacion] = useState<FmvClasificacion[]>([]);
  const [clsStatus, setClsStatus] = useState<Status>('idle');

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null); // teamId of just-saved team
  const [saveError, setSaveError] = useState('');

  // Load divisiones when competicion changes
  useEffect(() => {
    if (!competicionId) { setDivisiones([]); setDivisionId(''); return; }
    setDivStatus('loading');
    setDivisiones([]); setDivisionId('');
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    setClasificacion([]);
    fetch(`/api/fmv/divisiones?competicionId=${competicionId}`)
      .then(r => r.json())
      .then(data => { setDivisiones(data); setDivStatus('idle'); })
      .catch(() => setDivStatus('error'));
  }, [competicionId]);

  // Load fases when division changes
  useEffect(() => {
    if (!divisionId) { setFases([]); setFaseId(''); return; }
    setFaseStatus('loading');
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    setClasificacion([]);
    fetch(`/api/fmv/fases?divisionId=${divisionId}`)
      .then(r => r.json())
      .then(data => { setFases(data); setFaseStatus('idle'); })
      .catch(() => setFaseStatus('error'));
  }, [divisionId]);

  // Load grupos when fase changes
  useEffect(() => {
    if (!faseId) { setGrupos([]); setGrupoId(''); return; }
    setGrupoStatus('loading');
    setGrupos([]); setGrupoId('');
    setClasificacion([]);
    fetch(`/api/fmv/grupos?faseId=${faseId}`)
      .then(r => r.json())
      .then(data => { setGrupos(data); setGrupoStatus('idle'); })
      .catch(() => setGrupoStatus('error'));
  }, [faseId]);

  // Load clasificacion when grupo changes
  useEffect(() => {
    if (!grupoId) { setClasificacion([]); return; }
    setClsStatus('loading');
    setClasificacion([]);
    setSaved(null);
    fetch(`/api/fmv/clasificacion?grupoId=${grupoId}`)
      .then(r => r.json())
      .then(data => { setClasificacion(data); setClsStatus('idle'); })
      .catch(() => setClsStatus('error'));
  }, [grupoId]);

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
    setSaved(team.club_Id);
    onSaved?.(grupoId, team.club_Id, team.nombre);
    if (redirectTo) {
      router.push(redirectTo);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cascading dropdowns */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Categoría"
          value={competicionId}
          options={initialCompeticiones.map(c => ({ id: c.id, label: c.nombre_comp }))}
          status="idle"
          onChange={setCompeticionId}
          placeholder="Selecciona categoría"
        />
        <Select
          label="División"
          value={divisionId}
          options={divisiones.map(d => ({ id: d.id, label: d.nombre }))}
          status={divStatus}
          onChange={setDivisionId}
          placeholder={competicionId ? 'Selecciona división' : '—'}
        />
        <Select
          label="Fase"
          value={faseId}
          options={fases.map(f => ({ id: f.id, label: f.nombre }))}
          status={faseStatus}
          onChange={setFaseId}
          placeholder={divisionId ? 'Selecciona fase' : '—'}
        />
        <Select
          label="Grupo"
          value={grupoId}
          options={grupos.map(g => ({ id: g.id, label: g.nombre }))}
          status={grupoStatus}
          onChange={setGrupoId}
          placeholder={faseId ? 'Selecciona grupo' : '—'}
        />
      </div>

      {/* Team list */}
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
              <p className="text-sm text-muted-foreground mb-3">
                Selecciona tu equipo:
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {clasificacion.map(row => {
                  const isJustSaved = saved === row.club_Id;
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
