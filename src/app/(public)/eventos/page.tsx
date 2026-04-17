import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { EventCard } from '@/components/events/EventCard';
import { EventFilters } from '@/components/events/EventFilters';
import { SuggestEventForm } from '@/components/events/SuggestEventForm';
import type { Event, EventType } from '@/services/events/types';

export const metadata = { title: 'Eventos — BaseVoley' };

interface PageProps {
  searchParams: Promise<{
    type?: string;
    region?: string;
    from?: string;
    to?: string;
  }>;
}

async function fetchEvents(filters: {
  type?: string;
  region?: string;
  from?: string;
  to?: string;
}): Promise<Event[]> {
  const supabase = await createClient();

  let query = supabase
    .from('events')
    .select('*, organizer:organizers(*)')
    .eq('status', 'published')
    .order('start_date', { ascending: true });

  if (filters.type) query = query.eq('type', filters.type as EventType);
  if (filters.region) query = query.eq('region', filters.region);
  if (filters.from) query = query.gte('start_date', filters.from);
  if (filters.to) query = query.lte('start_date', filters.to);

  const { data } = await query;
  return (data ?? []) as Event[];
}

export default async function EventosPage({ searchParams }: PageProps) {
  const filters = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const events = await fetchEvents(filters);

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Eventos</h1>
      <p className="text-muted-foreground mb-8">
        Torneos, campus, tecnificaciones y más del voley base en España.
      </p>

      <div className="mb-6">
        <Suspense>
          <EventFilters />
        </Suspense>
      </div>

      {events.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <p className="text-muted-foreground">
            No hay eventos publicados con los filtros seleccionados.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mb-10">
          {events.map(ev => (
            <EventCard key={ev.id} event={ev} />
          ))}
        </div>
      )}

      <div className="border-t pt-8 mt-8">
        <SuggestEventForm isAuthenticated={!!user} />
      </div>
    </div>
  );
}
