import type { Event, Organizer } from '@/services/events/types';

export const organizer: Organizer = {
  id: 'org-1',
  name: 'FMV',
  type: 'federation',
  website: 'https://fmvoley.com',
  verified: true,
  user_id: null,
  created_at: '2026-01-01T00:00:00Z',
};

export function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'evt-1',
    name: 'Torneo Ciudad de Madrid',
    organizer_id: 'org-1',
    organizer: organizer,
    type: 'tournament',
    categories: ['Cadete', 'Júnior'],
    region: 'Madrid',
    start_date: '2026-05-10',
    end_date: '2026-05-11',
    location: 'Pabellón Municipal de Alcalá',
    registration_url: 'https://example.com/inscripcion',
    source_url: null,
    image_url: null,
    status: 'published',
    featured: false,
    submitted_by: null,
    created_at: '2026-04-01T00:00:00Z',
    ...overrides,
  };
}

export const publishedEvents: Event[] = [
  makeEvent({ id: 'evt-1', name: 'Torneo Ciudad de Madrid' }),
  makeEvent({
    id: 'evt-2',
    name: 'Campus de Verano Valencia',
    type: 'campus',
    region: 'Valencia',
    organizer_id: null,
    organizer: null,
    registration_url: null,
    categories: ['Alevín', 'Benjamín'],
    featured: true,
    start_date: '2026-07-01',
    end_date: '2026-07-05',
  }),
];

export const pendingEvent: Event = makeEvent({
  id: 'evt-3',
  name: 'Tecnificación Cadete',
  type: 'technification',
  status: 'pending',
  registration_url: null,
  end_date: null,
});
