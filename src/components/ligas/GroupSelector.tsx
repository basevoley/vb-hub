'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

type Status = 'idle' | 'loading' | 'error';

interface Federacion { id: string; codigo: string; nombre: string; logo_url: string | null; logo_url_externo: string | null }
interface Competicion { id: string; nombre: string; categoria_id: string; federacion_id: string; modalidad: string; tipo_competicion: string }
interface Fase { id: string; nombre: string }
interface Grupo { id: string; nombre: string }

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
  options: { id: string; label: string; group?: string }[];
  status: Status;
  onChange: (id: string) => void;
  placeholder: string;
}) {
  const htmlId = `select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlId} className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </label>
      <select
        id={htmlId}
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={status === 'loading' || options.length === 0}
        className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <option value="">{status === 'loading' ? 'Cargando…' : placeholder}</option>
        {(() => {
          const distinctGroups = [...new Set(options.map(o => o.group).filter(Boolean))] as string[];
          if (distinctGroups.length > 1) {
            const groupLabels: Record<string, string> = { Liga: 'Ligas', Torneo: 'Torneos' };
            return distinctGroups.map(g => (
              <optgroup key={g} label={groupLabels[g] ?? g}>
                {options.filter(o => o.group === g).map(o => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </optgroup>
            ));
          }
          return options.map(o => (
            <option key={o.id} value={o.id}>{o.label}</option>
          ));
        })()}
      </select>
    </div>
  );
}

export function GroupSelector() {
  const router = useRouter();

  // ── Federation tabs ──────────────────────────────────────────────────────────
  const [federaciones, setFederaciones] = useState<Federacion[]>([]);
  const [federacionId, setFederacionId] = useState('');
  const [fedStatus, setFedStatus] = useState<Status>('loading');

  // ── Competicion → Fase → Grupo cascade ──────────────────────────────────────
  const [competiciones, setCompeticiones] = useState<Competicion[]>([]);
  const [competicionId, setCompeticionId] = useState('');
  const [compStatus, setCompStatus] = useState<Status>('idle');

  const [fases, setFases] = useState<Fase[]>([]);
  const [faseId, setFaseId] = useState('');
  const [faseStatus, setFaseStatus] = useState<Status>('idle');

  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [grupoId, setGrupoId] = useState('');
  const [grupoStatus, setGrupoStatus] = useState<Status>('idle');

  // Load all federations on mount; default to the first one
  useEffect(() => {
    fetch('/api/fmv/federaciones')
      .then(r => r.json())
      .then((data: Federacion[]) => {
        setFederaciones(data);
        setFedStatus('idle');
        if (data.length > 0) setFederacionId(data[0].id);
      })
      .catch(() => setFedStatus('error'));
  }, []);

  // Federation → competitions (filtered to current season)
  useEffect(() => {
    setCompeticiones([]); setCompeticionId('');
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    if (!federacionId) { setCompStatus('idle'); return; }
    setCompStatus('loading');
    fetch(`/api/fmv/competiciones?federacionId=${federacionId}`)
      .then(r => r.json())
      .then((data: Competicion[]) => { setCompeticiones(data); setCompStatus('idle'); })
      .catch(() => setCompStatus('error'));
  }, [federacionId]);

  // Competition → fases
  useEffect(() => {
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    if (!competicionId) { setFaseStatus('idle'); return; }
    setFaseStatus('loading');
    fetch(`/api/fmv/fases?competicionId=${competicionId}`)
      .then(r => r.json())
      .then((data: Fase[]) => {
        setFases(data);
        setFaseStatus('idle');
        // Auto-select if only one fase
        if (data.length === 1) setFaseId(data[0].id);
      })
      .catch(() => setFaseStatus('error'));
  }, [competicionId]);

  // Fase → grupos
  useEffect(() => {
    setGrupos([]); setGrupoId('');
    if (!faseId) { setGrupoStatus('idle'); return; }
    setGrupoStatus('loading');
    fetch(`/api/fmv/grupos?faseId=${faseId}`)
      .then(r => r.json())
      .then((data: Grupo[]) => {
        setGrupos(data);
        setGrupoStatus('idle');
        // Auto-select if only one grupo
        if (data.length === 1) setGrupoId(data[0].id);
      })
      .catch(() => setGrupoStatus('error'));
  }, [faseId]);

  // Navigate when grupo selected
  useEffect(() => {
    if (grupoId) router.push(`/ligas/${grupoId}`);
  }, [grupoId, router]);

  const activeFed = federaciones.find(f => f.id === federacionId);

  return (
    <div className="space-y-6">
      {/* Federation selector */}
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
          Federación
        </p>
        {fedStatus === 'loading' && (
          <div className="flex gap-2">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-10 w-24 rounded-md border bg-muted/30 animate-pulse" />
            ))}
          </div>
        )}
        {fedStatus === 'error' && (
          <p className="text-sm text-destructive">Error cargando federaciones.</p>
        )}
        {fedStatus === 'idle' && federaciones.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {federaciones.map(f => {
              const logo = f.logo_url ?? f.logo_url_externo;
              const isActive = f.id === federacionId;
              return (
                <button
                  key={f.id}
                  onClick={() => setFederacionId(f.id)}
                  className={[
                    'flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:border-foreground hover:text-foreground',
                  ].join(' ')}
                >
                  {logo && (
                    <Image
                      src={logo}
                      alt={f.nombre}
                      width={20}
                      height={20}
                      className="object-contain shrink-0"
                      unoptimized
                    />
                  )}
                  {f.codigo}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Competicion / Fase / Grupo cascade */}
      {federacionId && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {compStatus === 'idle' && competiciones.length === 0 ? (
            <p className="text-sm text-muted-foreground col-span-full">
              {activeFed ? `${activeFed.nombre} — próximamente.` : 'Sin competiciones disponibles.'}
            </p>
          ) : (
            <>
              <Select
                label="Competición"
                value={competicionId}
                options={competiciones.map(c => ({ id: c.id, label: c.nombre, group: c.tipo_competicion }))}
                status={compStatus}
                onChange={setCompeticionId}
                placeholder="Selecciona competición"
              />
              <Select
                label="Fase"
                value={faseId}
                options={fases.map(f => ({ id: f.id, label: f.nombre }))}
                status={faseStatus}
                onChange={setFaseId}
                placeholder={competicionId ? 'Selecciona fase' : '—'}
              />
              <Select
                label="Grupo"
                value={grupoId}
                options={grupos.map(g => ({ id: g.id, label: g.nombre }))}
                status={grupoStatus}
                onChange={setGrupoId}
                placeholder={faseId ? 'Selecciona grupo' : '—'}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
