import Link from 'next/link';
import Image from 'next/image';
import { EVENT_TYPE_LABELS } from '@/services/events/types';
import type { Event } from '@/services/events/types';
import { cn } from '@/lib/utils';

interface Props {
  event: Event;
}

function formatDateRange(start: string, end?: string | null): string {
  const startDate = new Date(start + 'T00:00:00');
  const startStr = startDate.toLocaleDateString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  if (!end || end === start) return startStr;
  const endDate = new Date(end + 'T00:00:00');
  const endStr = endDate.toLocaleDateString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

export function EventCard({ event }: Props) {
  const typeLabel = EVENT_TYPE_LABELS[event.type] ?? event.type;

  return (
    <Link
      href={`/eventos/${event.id}`}
      className={cn(
        'flex flex-col rounded-lg border overflow-hidden hover:border-foreground transition-colors',
        event.featured && 'border-primary/50 bg-primary/5',
      )}
    >
      {event.image_url && (
        <div className="relative h-40 w-full bg-muted">
          <Image
            src={event.image_url}
            alt={event.name}
            fill
            className="object-cover"
            unoptimized
          />
        </div>
      )}
      <div className="p-4 flex flex-col gap-2 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
            {typeLabel}
          </span>
          {event.featured && (
            <span className="text-xs font-medium text-primary">Destacado</span>
          )}
        </div>
        <h3 className="font-semibold leading-snug">{event.name}</h3>
        <div className="text-sm text-muted-foreground space-y-1 mt-auto">
          <p>{formatDateRange(event.start_date, event.end_date)}</p>
          {event.location && <p>{event.location}</p>}
          {event.region && <p>{event.region}</p>}
          {event.organizer && (
            <p className="text-xs">{event.organizer.name}</p>
          )}
        </div>
        {event.categories.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {event.categories.map(cat => (
              <span key={cat} className="text-xs bg-muted px-1.5 py-0.5 rounded">
                {cat}
              </span>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}
