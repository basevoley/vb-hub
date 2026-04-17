import { createClient } from '@/lib/supabase/server';
import { EventAdminTable } from '@/components/admin/EventAdminTable';
import { AddEventForm } from '@/components/admin/AddEventForm';
import type { Event } from '@/services/events/types';

export const metadata = { title: 'Gestión de eventos — Admin' };

export default async function AdminEventosPage() {
  const supabase = await createClient();

  // Admin can read all events via RLS (is_admin in JWT metadata)
  const { data } = await supabase
    .from('events')
    .select('*, organizer:organizers(*)')
    .order('status', { ascending: true })   // pending first
    .order('created_at', { ascending: false });

  const events = (data ?? []) as Event[];

  const pending = events.filter(e => e.status === 'pending');
  const rest = events.filter(e => e.status !== 'pending');

  return (
    <div className="space-y-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Gestión de eventos</h1>
        <AddEventForm />
      </div>

      {pending.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold mb-3">
            Pendientes de revisión
            <span className="ml-2 text-sm font-normal text-muted-foreground">({pending.length})</span>
          </h2>
          <EventAdminTable events={pending} />
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold mb-3">Todos los eventos</h2>
        <EventAdminTable events={rest} />
      </section>
    </div>
  );
}
