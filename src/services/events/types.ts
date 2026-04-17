export type EventType =
  | 'tournament'
  | 'camp'
  | 'campus'
  | 'technification'
  | 'masterclass'
  | 'seminar'
  | 'other';

export type EventStatus = 'draft' | 'pending' | 'published';

export type OrganizerType = 'federation' | 'club' | 'private' | 'government';

export interface Organizer {
  id: string;
  name: string;
  type: OrganizerType;
  website?: string | null;
  verified: boolean;
  user_id?: string | null;
  created_at: string;
}

export interface Event {
  id: string;
  name: string;
  organizer_id?: string | null;
  organizer?: Organizer | null;
  type: EventType;
  categories: string[];
  region?: string | null;
  start_date: string;
  end_date?: string | null;
  location?: string | null;
  registration_url?: string | null;
  source_url?: string | null;
  image_url?: string | null;
  status: EventStatus;
  featured: boolean;
  submitted_by?: string | null;
  created_at: string;
}

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  tournament: 'Torneo',
  camp: 'Concentración',
  campus: 'Campus',
  technification: 'Tecnificación',
  masterclass: 'Masterclass',
  seminar: 'Seminario',
  other: 'Otro',
};

export const EVENT_TYPES = Object.keys(EVENT_TYPE_LABELS) as EventType[];

export const CATEGORIES = [
  'Alevín', 'Benjamín', 'Infantil', 'Cadete', 'Júnior', 'Sénior',
  'Sala', 'Playa',
] as const;

export const REGIONS = [
  'Madrid', 'Valencia', 'Cataluña', 'Andalucía', 'Nacional', 'Otro',
] as const;

export type Region = (typeof REGIONS)[number];
