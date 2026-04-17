import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/server';
import { EVENT_TYPE_LABELS } from '@/services/events/types';
import type { Event } from '@/services/events/types';

interface PageProps {
  params: Promise<{ id: string }>;
}

function formatDateRange(start: string, end?: string | null): string {
  const startDate = new Date(start + 'T00:00:00');
  const startStr = startDate.toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  if (!end || end === start) return startStr;
  const endDate = new Date(end + 'T00:00:00');
  const endStr = endDate.toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

export default async function EventDetailPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from('events')
    .select('*, organizer:organizers(*)')
    .eq('id', id)
    .single();

  if (!data) notFound();
  const event = data as Event;

  return (
    <div className="container mx-auto px-4 py-10 max-w-3xl">
      <Link
        href="/eventos"
        className="text-sm text-muted-foreground hover:text-foreground transition-colors mb-6 block"
      >
        ← Volver a eventos
      </Link>

      {event.image_url && (
        <div className="relative h-64 w-full rounded-lg overflow-hidden mb-6 bg-muted">
          <Image
            src={event.image_url}
            alt={event.name}
            fill
            className="object-cover"
            unoptimized
          />
        </div>
      )}

      <div className="flex items-start justify-between gap-4 mb-4">
        <h1 className="text-3xl font-bold tracking-tight">{event.name}</h1>
        <span className="text-sm font-medium px-3 py-1 rounded-full bg-muted text-muted-foreground shrink-0">
          {EVENT_TYPE_LABELS[event.type] ?? event.type}
        </span>
      </div>

      <dl className="grid gap-3 text-sm mb-8">
        <div className="flex gap-3">
          <dt className="w-28 text-muted-foreground shrink-0">Fechas</dt>
          <dd>{formatDateRange(event.start_date, event.end_date)}</dd>
        </div>
        {event.location && (
          <div className="flex gap-3">
            <dt className="w-28 text-muted-foreground shrink-0">Lugar</dt>
            <dd>{event.location}</dd>
          </div>
        )}
        {event.region && (
          <div className="flex gap-3">
            <dt className="w-28 text-muted-foreground shrink-0">Región</dt>
            <dd>{event.region}</dd>
          </div>
        )}
        {event.categories.length > 0 && (
          <div className="flex gap-3">
            <dt className="w-28 text-muted-foreground shrink-0">Categorías</dt>
            <dd className="flex flex-wrap gap-1">
              {event.categories.map(cat => (
                <span key={cat} className="bg-muted px-1.5 py-0.5 rounded text-xs">{cat}</span>
              ))}
            </dd>
          </div>
        )}
        {event.organizer && (
          <div className="flex gap-3">
            <dt className="w-28 text-muted-foreground shrink-0">Organizador</dt>
            <dd>
              {event.organizer.website ? (
                <a
                  href={event.organizer.website}
                  className="hover:underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {event.organizer.name}
                </a>
              ) : (
                event.organizer.name
              )}
            </dd>
          </div>
        )}
        {event.source_url && (
          <div className="flex gap-3">
            <dt className="w-28 text-muted-foreground shrink-0">Más info</dt>
            <dd>
              <a
                href={event.source_url}
                className="hover:underline break-all"
                target="_blank"
                rel="noreferrer"
              >
                {event.source_url}
              </a>
            </dd>
          </div>
        )}
      </dl>

      {event.registration_url && (
        <a
          href={event.registration_url}
          className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          target="_blank"
          rel="noreferrer"
        >
          Inscribirse
        </a>
      )}
    </div>
  );
}
