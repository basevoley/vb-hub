'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { EVENT_TYPES, EVENT_TYPE_LABELS, CATEGORIES, REGIONS } from '@/services/events/types';
import type { EventType, EventStatus } from '@/services/events/types';

const INITIAL_STATE = {
  name: '',
  type: '' as EventType | '',
  status: 'published' as EventStatus,
  start_date: '',
  end_date: '',
  location: '',
  region: '',
  registration_url: '',
  source_url: '',
  categories: [] as string[],
  featured: false,
};

export function AddEventForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_STATE);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
      >
        + Añadir evento
      </button>
    );
  }

  function toggleCategory(cat: string) {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter(c => c !== cat)
        : [...prev.categories, cat],
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name || !form.type || !form.start_date) {
      setError('Nombre, tipo y fecha de inicio son obligatorios.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          end_date: form.end_date || null,
          location: form.location || null,
          region: form.region || null,
          registration_url: form.registration_url || null,
          source_url: form.source_url || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Error ${res.status}`);
      }
      setForm(INITIAL_STATE);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear el evento.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Añadir evento</h3>
        <button onClick={() => setOpen(false)} className="text-sm text-muted-foreground hover:text-foreground">✕</button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 flex flex-col gap-1">
            <label htmlFor="add-name" className="text-sm font-medium">
              Nombre <span className="text-destructive">*</span>
            </label>
            <input
              id="add-name"
              type="text"
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-type" className="text-sm font-medium">
              Tipo <span className="text-destructive">*</span>
            </label>
            <select
              id="add-type"
              value={form.type}
              onChange={e => setForm(p => ({ ...p, type: e.target.value as EventType }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Seleccionar</option>
              {EVENT_TYPES.map(t => (
                <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-status" className="text-sm font-medium">Estado</label>
            <select
              id="add-status"
              value={form.status}
              onChange={e => setForm(p => ({ ...p, status: e.target.value as EventStatus }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="published">Publicado</option>
              <option value="draft">Borrador</option>
              <option value="pending">Pendiente</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-start" className="text-sm font-medium">
              Fecha inicio <span className="text-destructive">*</span>
            </label>
            <input
              id="add-start"
              type="date"
              value={form.start_date}
              onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-end" className="text-sm font-medium">Fecha fin</label>
            <input
              id="add-end"
              type="date"
              value={form.end_date}
              onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-location" className="text-sm font-medium">Lugar</label>
            <input
              id="add-location"
              type="text"
              value={form.location}
              onChange={e => setForm(p => ({ ...p, location: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-region" className="text-sm font-medium">Región</label>
            <select
              id="add-region"
              value={form.region}
              onChange={e => setForm(p => ({ ...p, region: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Seleccionar</option>
              {REGIONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="add-reg-url" className="text-sm font-medium">Enlace de inscripción</label>
            <input
              id="add-reg-url"
              type="url"
              value={form.registration_url}
              onChange={e => setForm(p => ({ ...p, registration_url: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="sm:col-span-2 flex flex-col gap-2">
            <span className="text-sm font-medium">Categorías</span>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(cat => (
                <label key={cat} className="flex items-center gap-1.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.categories.includes(cat)}
                    onChange={() => toggleCategory(cat)}
                    className="rounded"
                  />
                  {cat}
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={form.featured}
              onChange={e => setForm(p => ({ ...p, featured: e.target.checked }))}
              className="rounded"
            />
            Destacado
          </label>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Guardando…' : 'Guardar evento'}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
