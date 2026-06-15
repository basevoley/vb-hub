'use client';

import Image from 'next/image';
import { cn } from '@/lib/utils';
import { useGroupCascade, type TeamRow, type Categoria } from '@/hooks/useGroupCascade';

function catLabel(c: Categoria) {
  return `${c.nombre} ${c.genero}${c.tipo !== 'Pista' ? ` (${c.tipo})` : ''}`;
}

function LabeledSelect({
  label, value, options, disabled, placeholder, onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  disabled: boolean;
  placeholder: string;
  onChange: (id: string) => void;
}) {
  const id = `ts-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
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
        {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </div>
  );
}

interface Props {
  /**
   * When provided, teams are rendered as clickable buttons and this callback
   * fires when the user picks one. When omitted, teams are display-only cards.
   */
  onSelect?: (team: TeamRow) => void;
  /** Highlight this equipo id as already selected. */
  selectedTeamId?: string | null;
  /** Whether a save action is in progress (disables buttons). */
  saving?: boolean;
}

export function TeamSelector({ onSelect, selectedTeamId, saving }: Props) {
  const {
    categorias, catStatus, categoriaId, setCategoria,
    competiciones, compStatus, competicionId, setCompeticion,
    equipos, equiposStatus,
  } = useGroupCascade();

  const interactive = !!onSelect;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <LabeledSelect
          label="Categoría"
          value={categoriaId}
          options={categorias.map(c => ({ id: c.id, label: catLabel(c) }))}
          disabled={catStatus === 'loading' || categorias.length === 0}
          placeholder={catStatus === 'loading' ? 'Cargando…' : 'Selecciona categoría'}
          onChange={setCategoria}
        />
        <LabeledSelect
          label="Competición"
          value={competicionId}
          options={competiciones.map(c => ({ id: c.id, label: c.nombre }))}
          disabled={compStatus === 'loading' || competiciones.length === 0}
          placeholder={compStatus === 'loading' ? 'Cargando…' : categoriaId ? 'Selecciona competición' : '—'}
          onChange={setCompeticion}
        />
      </div>

      {competicionId && (
        <div>
          {equiposStatus === 'loading' && (
            <p className="text-sm text-muted-foreground">Cargando equipos…</p>
          )}
          {equiposStatus === 'error' && (
            <p className="text-sm text-destructive">Error al cargar los equipos.</p>
          )}
          {equiposStatus === 'idle' && equipos.length === 0 && (
            <p className="text-sm text-muted-foreground">No hay equipos registrados en esta competición.</p>
          )}
          {equiposStatus === 'idle' && equipos.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {equipos.map(team => {
                const isSelected = selectedTeamId === team.id;
                const inner = (
                  <div className="flex items-center gap-3 min-w-0">
                    {team.logo && (
                      <Image
                        src={team.logo}
                        alt={team.nombre}
                        width={28}
                        height={28}
                        className="object-contain shrink-0"
                        unoptimized
                      />
                    )}
                    <span className="font-medium truncate flex-1">{team.nombre}</span>
                    {isSelected && (
                      <span className="text-xs font-medium text-primary shrink-0">✓ Añadido</span>
                    )}
                  </div>
                );

                if (interactive) {
                  return (
                    <button
                      key={team.id}
                      onClick={() => onSelect(team)}
                      disabled={saving}
                      className={cn(
                        'rounded-md border px-4 py-3 text-left text-sm transition-colors',
                        isSelected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'hover:border-foreground hover:bg-muted/50',
                        saving && 'opacity-50 cursor-not-allowed',
                      )}
                    >
                      {inner}
                    </button>
                  );
                }

                return (
                  <div key={team.id} className="rounded-md border px-4 py-3 text-sm">
                    {inner}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
