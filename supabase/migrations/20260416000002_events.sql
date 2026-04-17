-- organizers
create table public.organizers (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  type text not null check (type in ('federation', 'club', 'private', 'government')),
  website text,
  verified boolean default false not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz default now() not null
);

alter table public.organizers enable row level security;

create policy "organizers public read" on public.organizers
  for select using (true);

create policy "organizers admin write" on public.organizers
  for all
  using ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- events
create table public.events (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  organizer_id uuid references public.organizers(id) on delete set null,
  type text not null check (type in ('tournament', 'camp', 'campus', 'technification', 'masterclass', 'seminar', 'other')),
  categories text[] not null default '{}',
  region text,
  start_date date not null,
  end_date date,
  location text,
  registration_url text,
  source_url text,
  image_url text,
  status text not null default 'pending' check (status in ('draft', 'pending', 'published')),
  featured boolean default false not null,
  submitted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now() not null
);

alter table public.events enable row level security;

-- Published events are public; admins see everything
create policy "events select" on public.events
  for select
  using (
    status = 'published'
    or (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  );

-- Any authenticated user can suggest an event (always lands as pending)
create policy "events suggest" on public.events
  for insert
  with check (auth.uid() is not null);

-- Admins can update and delete
create policy "events admin write" on public.events
  for all
  using ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

create index events_status_start_date on public.events(status, start_date);
create index events_type on public.events(type);
create index events_region on public.events(region);
