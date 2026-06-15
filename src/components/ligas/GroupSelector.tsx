'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Status = 'idle' | 'loading' | 'error';

interface Categoria { id: string; nombre: string; genero: string; tipo: string }
interface Competicion { id: string; nombre: string }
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

export function GroupSelector() {
  const router = useRouter();

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [categoriaId, setCategoriaId] = useState('');
  const [catStatus, setCatStatus] = useState<Status>('loading');

  const [competiciones, setCompeticiones] = useState<Competicion[]>([]);
  const [competicionId, setCompeticionId] = useState('');
  const [compStatus, setCompStatus] = useState<Status>('idle');

  const [fases, setFases] = useState<Fase[]>([]);
  const [faseId, setFaseId] = useState('');
  const [faseStatus, setFaseStatus] = useState<Status>('idle');

  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [grupoId, setGrupoId] = useState('');
  const [grupoStatus, setGrupoStatus] = useState<Status>('idle');

  // Load categories on mount
  useEffect(() => {
    fetch('/api/fmv/categorias')
      .then(r => r.json())
      .then((data: Categoria[]) => { setCategorias(data); setCatStatus('idle'); })
      .catch(() => setCatStatus('error'));
  }, []);

  // Category → competitions
  useEffect(() => {
    setCompeticiones([]); setCompeticionId('');
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    if (!categoriaId) { setCompStatus('idle'); return; }
    setCompStatus('loading');
    fetch(`/api/fmv/competiciones?categoriaId=${categoriaId}`)
      .then(r => r.json())
      .then((data: Competicion[]) => { setCompeticiones(data); setCompStatus('idle'); })
      .catch(() => setCompStatus('error'));
  }, [categoriaId]);

  // Competition → fases
  useEffect(() => {
    setFases([]); setFaseId('');
    setGrupos([]); setGrupoId('');
    if (!competicionId) { setFaseStatus('idle'); return; }
    setFaseStatus('loading');
    fetch(`/api/fmv/fases?competicionId=${competicionId}`)
      .then(r => r.json())
      .then((data: Fase[]) => { setFases(data); setFaseStatus('idle'); })
      .catch(() => setFaseStatus('error'));
  }, [competicionId]);

  // Fase → grupos
  useEffect(() => {
    setGrupos([]); setGrupoId('');
    if (!faseId) { setGrupoStatus('idle'); return; }
    setGrupoStatus('loading');
    fetch(`/api/fmv/grupos?faseId=${faseId}`)
      .then(r => r.json())
      .then((data: Grupo[]) => { setGrupos(data); setGrupoStatus('idle'); })
      .catch(() => setGrupoStatus('error'));
  }, [faseId]);

  // Navigate when grupo selected
  useEffect(() => {
    if (grupoId) router.push(`/ligas/${grupoId}`);
  }, [grupoId, router]);

  const catLabel = (c: Categoria) => `${c.nombre} ${c.genero}${c.tipo !== 'Pista' ? ` (${c.tipo})` : ''}`;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Select
        label="Categoría"
        value={categoriaId}
        options={categorias.map(c => ({ id: c.id, label: catLabel(c) }))}
        status={catStatus}
        onChange={setCategoriaId}
        placeholder="Selecciona categoría"
      />
      <Select
        label="Competición"
        value={competicionId}
        options={competiciones.map(c => ({ id: c.id, label: c.nombre }))}
        status={compStatus}
        onChange={setCompeticionId}
        placeholder={categoriaId ? 'Selecciona competición' : '—'}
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
    </div>
  );
}
