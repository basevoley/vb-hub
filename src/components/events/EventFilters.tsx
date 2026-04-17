'use client';

import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { EVENT_TYPE_LABELS, EVENT_TYPES, REGIONS } from '@/services/events/types';
import type { EventType } from '@/services/events/types';

export function EventFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function update(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`${pathname}?${params.toString()}`);
  }

  const type = searchParams.get('type') ?? '';
  const region = searchParams.get('region') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';

  return (
    <div className="flex flex-wrap gap-3 items-end">
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-type" className="text-xs text-muted-foreground">Tipo</label>
        <select
          id="filter-type"
          value={type}
          onChange={e => update('type', e.target.value)}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Todos los tipos</option>
          {EVENT_TYPES.map(t => (
            <option key={t} value={t}>{EVENT_TYPE_LABELS[t as EventType]}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="filter-region" className="text-xs text-muted-foreground">Región</label>
        <select
          id="filter-region"
          value={region}
          onChange={e => update('region', e.target.value)}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Todas las regiones</option>
          {REGIONS.map(r => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="filter-from" className="text-xs text-muted-foreground">Desde</label>
        <input
          id="filter-from"
          type="date"
          value={from}
          onChange={e => update('from', e.target.value)}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="filter-to" className="text-xs text-muted-foreground">Hasta</label>
        <input
          id="filter-to"
          type="date"
          value={to}
          onChange={e => update('to', e.target.value)}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        />
      </div>

      {(type || region || from || to) && (
        <button
          onClick={() => router.push(pathname)}
          className="h-9 px-3 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Limpiar filtros
        </button>
      )}
    </div>
  );
}
