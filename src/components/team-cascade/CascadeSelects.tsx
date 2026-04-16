'use client';

import type { FmvCompeticion } from '@/services/fmv/types';
import type { UseTeamCascadeResult } from '@/hooks/useTeamCascade';

interface SelectProps {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  disabled: boolean;
  placeholder: string;
  onChange: (id: string) => void;
}

function LabeledSelect({ label, value, options, disabled, placeholder, onChange }: SelectProps) {
  const id = `cascade-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

interface Props {
  competiciones: FmvCompeticion[];
  cascade: UseTeamCascadeResult;
}

export function CascadeSelects({ competiciones, cascade }: Props) {
  const {
    competicionId, setCompeticionId,
    divisiones, divisionId, setDivisionId, divStatus,
    grupos, grupoId, setGrupoId, grupoStatus,
  } = cascade;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <LabeledSelect
        label="Categoría"
        value={competicionId}
        options={competiciones.map(c => ({ id: c.id, label: c.nombre_comp }))}
        disabled={false}
        placeholder="Selecciona categoría"
        onChange={setCompeticionId}
      />
      <LabeledSelect
        label="División"
        value={divisionId}
        options={divisiones.map(d => ({ id: d.id, label: d.nombre }))}
        disabled={divStatus === 'loading' || divisiones.length === 0}
        placeholder={divStatus === 'loading' ? 'Cargando…' : competicionId ? 'Selecciona división' : '—'}
        onChange={setDivisionId}
      />
      <LabeledSelect
        label="Grupo"
        value={grupoId}
        options={grupos.map(g => ({ id: g.id, label: g.nombre }))}
        disabled={grupoStatus === 'loading' || grupos.length === 0}
        placeholder={grupoStatus === 'loading' ? 'Cargando…' : divisionId ? 'Selecciona grupo' : '—'}
        onChange={setGrupoId}
      />
    </div>
  );
}
