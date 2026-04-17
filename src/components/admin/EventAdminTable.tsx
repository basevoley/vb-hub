'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Event } from '@/services/events/types';
import { EVENT_TYPE_LABELS } from '@/services/events/types';

interface Props {
  events: Event[];
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  draft: 'Borrador',
  published: 'Publicado',
};

const STATUS_CLASSES: Record<string, string> = {
  pending: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400',
  draft: 'bg-muted text-muted-foreground',
  published: 'bg-green-500/15 text-green-700 dark:text-green-400',
};

export function EventAdminTable({ events }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function approve(id: string) {
    setBusy(id);
    setError('');
    const res = await fetch(`/api/events/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'published' }),
    });
    setBusy(null);
    if (!res.ok) { setError('Error al aprobar el evento.'); return; }
    router.refresh();
  }

  async function remove(id: string) {
    if (!window.confirm('¿Eliminar este evento?')) return;
    setBusy(id);
    setError('');
    const res = await fetch(`/api/events/${id}`, { method: 'DELETE' });
    setBusy(null);
    if (!res.ok) { setError('Error al eliminar el evento.'); return; }
    router.refresh();
  }

  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay eventos.</p>;
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="px-4 py-2 text-left font-medium">Nombre</th>
              <th className="px-4 py-2 text-left font-medium">Tipo</th>
              <th className="px-4 py-2 text-left font-medium">Fecha</th>
              <th className="px-4 py-2 text-left font-medium">Región</th>
              <th className="px-4 py-2 text-left font-medium">Estado</th>
              <th className="px-4 py-2 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {events.map(ev => (
              <tr key={ev.id} className="hover:bg-muted/30">
                <td className="px-4 py-2">
                  <a
                    href={`/eventos/${ev.id}`}
                    className="hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {ev.name}
                  </a>
                </td>
                <td className="px-4 py-2">{EVENT_TYPE_LABELS[ev.type] ?? ev.type}</td>
                <td className="px-4 py-2 whitespace-nowrap">{ev.start_date}</td>
                <td className="px-4 py-2">{ev.region ?? '—'}</td>
                <td className="px-4 py-2">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLASSES[ev.status] ?? ''}`}>
                    {STATUS_LABELS[ev.status] ?? ev.status}
                  </span>
                </td>
                <td className="px-4 py-2 text-right space-x-2 whitespace-nowrap">
                  {ev.status !== 'published' && (
                    <button
                      onClick={() => approve(ev.id)}
                      disabled={busy === ev.id}
                      className="text-xs text-green-700 dark:text-green-400 hover:underline disabled:opacity-50"
                    >
                      Aprobar
                    </button>
                  )}
                  <button
                    onClick={() => remove(ev.id)}
                    disabled={busy === ev.id}
                    className="text-xs text-destructive hover:underline disabled:opacity-50"
                  >
                    Eliminar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
