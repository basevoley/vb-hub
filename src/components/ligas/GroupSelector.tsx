'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FmvCompeticion, FmvDivision, FmvFase, FmvGrupo } from '@/services/fmv/types';

interface Props {
  initialCompeticiones: FmvCompeticion[];
}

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
  const id = `select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </label>
      <select
        id={id}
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

export function GroupSelector({ initialCompeticiones }: Props) {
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

  // Load divisiones when competicion changes
  useEffect(() => {
    if (!competicionId) { setDivisiones([]); setDivisionId(''); return; }
    setDivStatus('loading');
    setDivisiones([]); setDivisionId('');
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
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
    fetch(`/api/fmv/grupos?faseId=${faseId}`)
      .then(r => r.json())
      .then(data => { setGrupos(data); setGrupoStatus('idle'); })
      .catch(() => setGrupoStatus('error'));
  }, [faseId]);

  // Navigate when grupo is selected
  useEffect(() => {
    if (grupoId) router.push(`/ligas/${grupoId}`);
  }, [grupoId, router]);

  return (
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
  );
}
