# vb-hub — BaseVoley

Public information website for base volleyball in Spain. Aggregates league standings, events (tournaments, campus, tecnificaciones), and team following.

Built with Next.js 15 (App Router), Supabase, Tailwind CSS + shadcn/ui.

## Dev setup

```bash
npm install
npm run dev        # http://localhost:3002
```

The Supabase project lives in `supabase/` (this directory). Run all Supabase commands from `vb-hub/`:

```bash
npx supabase start              # start local Supabase (Docker)
npx supabase db reset --local   # reset DB, run all migrations + seed
npx supabase stop
```

Supabase Studio runs at **http://localhost:54323** when started.

## Local dev accounts

| Role  | Email                | Password  |
|-------|----------------------|-----------|
| Admin | admin@localhost.dev  | admin123  |

The admin account is created automatically by `supabase/seed.sql` when you run `db reset`. Admin users can access `/admin/eventos` and manage event listings.

To grant admin rights to a different account, run in the SQL editor:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"is_admin": true}'::jsonb
where email = 'your@email.com';
```

Then sign out and back in.

## Commands

```bash
npm run dev          # dev server
npm run build        # production build
npm test             # run tests once (Vitest)
npm run test:watch   # watch mode
```

## Environment

Copy `.env.local.example` to `.env.local` (or set these variables):

```
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local anon key>
NEXT_PUBLIC_SITE_URL=http://localhost:3002
NEXT_PUBLIC_SOCKET_URL=http://localhost:3005    # Socket.io relay — for live score widgets
NEXT_PUBLIC_OVERLAY_URL=http://localhost:3001   # Spectator overlay app
TRACKER_URL=http://localhost:3000               # Server-side only — tracker launch redirect
```

> **Live score in local dev**: start the socket server with `CORS_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002` so the browser on port 3002 can connect.

The local anon key is printed by `npx supabase start`.
