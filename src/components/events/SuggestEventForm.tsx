'use client';

import { useState } from 'react';
import { EVENT_TYPES, EVENT_TYPE_LABELS, CATEGORIES, REGIONS } from '@/services/events/types';
import type { EventType } from '@/services/events/types';

interface Props {
  isAuthenticated: boolean;
}

const INITIAL_STATE = {
  name: '',
  type: '' as EventType | '',
  start_date: '',
  end_date: '',
  location: '',
  region: '',
  registration_url: '',
  source_url: '',
  categories: [] as string[],
};

export function SuggestEventForm({ isAuthenticated }: Props) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_STATE);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-sm underline underline-offset-4 text-muted-foreground hover:text-foreground transition-colors"
      >
        ¿Conoces un evento? Sugiérelo aquí
      </button>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="rounded-lg border p-6 space-y-2">
        <h3 className="font-semibold">Sugerir un evento</h3>
        <p className="text-sm text-muted-foreground">
          Necesitas iniciar sesión para sugerir eventos.
        </p>
        <a
          href="/login"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          Iniciar sesión
        </a>
      </div>
    );
  }

  if (success) {
    return (
      <div className="rounded-lg border border-green-500/30 bg-green-500/10 p-6">
        <p className="text-sm font-medium text-green-700 dark:text-green-400">
          ¡Gracias! Tu sugerencia ha sido recibida y será revisada pronto.
        </p>
        <button
          onClick={() => { setSuccess(false); setForm(INITIAL_STATE); }}
          className="mt-3 text-sm underline underline-offset-4 text-muted-foreground hover:text-foreground"
        >
          Sugerir otro evento
        </button>
      </div>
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
      const res = await fetch('/api/events/suggest', {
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
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar la sugerencia.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Sugerir un evento</h3>
        <button
          onClick={() => setOpen(false)}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 flex flex-col gap-1">
            <label htmlFor="suggest-name" className="text-sm font-medium">
              Nombre del evento <span className="text-destructive">*</span>
            </label>
            <input
              id="suggest-name"
              type="text"
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
              placeholder="p. ej. Torneo Ciudad de Madrid"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-type" className="text-sm font-medium">
              Tipo <span className="text-destructive">*</span>
            </label>
            <select
              id="suggest-type"
              value={form.type}
              onChange={e => setForm(p => ({ ...p, type: e.target.value as EventType }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Seleccionar tipo</option>
              {EVENT_TYPES.map(t => (
                <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-region" className="text-sm font-medium">Región</label>
            <select
              id="suggest-region"
              value={form.region}
              onChange={e => setForm(p => ({ ...p, region: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Seleccionar región</option>
              {REGIONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-start" className="text-sm font-medium">
              Fecha inicio <span className="text-destructive">*</span>
            </label>
            <input
              id="suggest-start"
              type="date"
              value={form.start_date}
              onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-end" className="text-sm font-medium">Fecha fin</label>
            <input
              id="suggest-end"
              type="date"
              value={form.end_date}
              onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-location" className="text-sm font-medium">Lugar</label>
            <input
              id="suggest-location"
              type="text"
              value={form.location}
              onChange={e => setForm(p => ({ ...p, location: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
              placeholder="Ciudad, pabellón..."
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="suggest-reg-url" className="text-sm font-medium">
              Enlace de inscripción
            </label>
            <input
              id="suggest-reg-url"
              type="url"
              value={form.registration_url}
              onChange={e => setForm(p => ({ ...p, registration_url: e.target.value }))}
              className="h-9 rounded-md border bg-background px-3 text-sm"
              placeholder="https://..."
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
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Enviando…' : 'Enviar sugerencia'}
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
