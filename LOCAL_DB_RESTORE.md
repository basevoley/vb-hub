# Local DB Restore

Run this sequence after `supabase db reset` or any other operation that wipes the local database.

## Prerequisites

- Local Supabase running (`npx supabase start` from `vb-hub/`)
- `vb-hub` dev server running (`npm run dev` from `vb-hub/`) — the TypeScript sync runs as a Next.js API route
- Python environment with `vb-hub/importers/requirements.txt` installed

## Environment variables

Fixed values for local Supabase:

```
# Python importer — direct Postgres connection (port 54322)
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
TEMPORADA=2025/2026

# Next.js app and TypeScript sync
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
SYNC_SECRET=local-dev-sync-secret
```

For production, `DATABASE_URL` is the session-mode pooler string from the Supabase
dashboard (Settings → Database → Connection string → Session mode).
All other production values come from `vb-hub/.env.local`.

## Step 1 — Populate fmv_* mirror tables

### Option A — Restore from snapshot (fast, no API calls)

A snapshot of the FMV mirror data lives at `supabase/fmv_seed.sql`. Apply it directly — completes in seconds:

```bash
docker exec -i supabase_db_vb-hub psql -U postgres -d postgres -f - < supabase/fmv_seed.sql
```

Or if `psql` is on your PATH:

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/fmv_seed.sql
```

### Option B — Pull fresh data from FMV API

Use this when you want up-to-date data (e.g. start of season, significant data drift). The `vb-hub` dev server must be running (`npm run dev`).

Run the `season` tier — fetches the full competition hierarchy (types → competitions → divisions → phases → groups), all jornadas, all fixtures, and all standings:

```bash
curl -X POST "http://localhost:3002/api/admin/sync?tier=season&force=true" \
  -H "Authorization: Bearer local-dev-sync-secret"
```

Takes several minutes. After it completes, regenerate the snapshot so future restores can use Option A:

```bash
cd vb-hub
npx supabase db dump --local --data-only --use-copy --schema public \
  -x public.categorias -x public.clasificaciones -x public.club_alias \
  -x public.clubes -x public.competiciones -x public.equipo_alias \
  -x public.equipos -x public.events -x public.fases -x public.federaciones \
  -x public.grupos -x public.inscripciones_grupo -x public.jornadas \
  -x public.match_stats -x public.match_streams -x public.organizers \
  -x public.partidos -x public.set_results -x public.temporadas \
  -x public.tracked_fixtures -x public.user_connected_accounts \
  -x public.user_followed_teams \
  -f supabase/fmv_seed.sql
```

The other sync tiers are for incremental updates during normal operation (not needed after a restore):

| Tier | Purpose | Frequency |
|---|---|---|
| `season` | Full hierarchy + fixtures + standings | Once per season / after reset |
| `calendar` | Refresh upcoming jornadas and unscored fixtures | Weekly |
| `results` | Update scores for finished matches | Every 2 hours |
| `standings` | Refresh standings for all groups | After results |

The `season` sync can take several minutes — it fetches every group, jornada, fixture, and standings table from the FMV API. Watch the dev server console for progress.

### Option C — Python bootstrap (live API, no ETL required)

Use this when the fmv_* mirror is unavailable or you want a fully live import.  
`sync_temporada` now runs as a full bootstrap (~6 700 API calls, ~10–15 min).  
No ETL or patches are needed afterwards — it writes directly to the canonical schema.

```bash
cd vb-hub/importers

DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
TEMPORADA='2025/2026' \
  python -m fmv.sync temporada
```

Skip Steps 2–3 entirely when using this option — proceed directly to Step 4 to verify.

## Step 2 — Run the canonical ETL

Transforms `fmv_*` → canonical schema tables. Run from `vb-hub/importers/`:

```bash
cd vb-hub/importers

DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  python -m fmv.etl
```

The ETL reads the FMV API base URL from `federaciones WHERE codigo='FMV'` — this row is inserted by migration `20260612000002_canonical_seed.sql` so it will always be present after a reset.

## Step 3 — Run the data-quality patches

Four patches must be applied in order after the ETL. Each is idempotent (safe to re-run). Run from `vb-hub/importers/` with the same env vars as Step 2.

```bash
# 1. Create equipos/inscripciones/clasificaciones from standings-only teams
#    (teams that appear in standings but have no played fixtures yet)
python -m fmv.patch_standings_teams

# 2. Insert partidos for fixtures whose jornadas were missed by the original
#    ETL pagination bug (now fixed, but needed for existing data)
python -m fmv.patch_partidos

# 3. Insert jornadas beyond the first 1000 and their partidos
python -m fmv.patch_jornadas

# 4. Trim trailing/internal whitespace from all name fields, create any
#    remaining missing equipos, fix NULL equipo IDs in partidos
python -m fmv.patch_trim_names
```

All four patches are in `vb-hub/importers/fmv/`.

## Option D — FVCM bootstrap (optional, standalone)

Scrapes all FVCM competition data into the canonical schema. Independent of FMV — can be run at any point after migrations are applied. Takes ~45 seconds (~42 HTTP requests at 1 req/sec).

```bash
cd vb-hub/importers

DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  python -m fvcm.sync
```

To import a single competition for testing (e.g. comp 196, group phase):

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  python -m fvcm.sync 196 1
```

Verify after import:

```sql
SELECT COUNT(*) FROM partidos WHERE fuente = 'fvcm';          -- ~500-600
SELECT COUNT(*) FROM competiciones cp
  JOIN federaciones f ON f.id = cp.federacion_id
  WHERE f.codigo = 'FVCM';                                    -- 21
SELECT COUNT(*) FROM clubes
  WHERE federacion_id = (SELECT id FROM federaciones WHERE codigo = 'FVCM');  -- ~80-120
```

The import is fully idempotent — running it twice produces identical row counts.

## Step 4 — Verify

```bash
# Quick row-count check
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  python -c "
from shared.client import SupabaseClient
db = SupabaseClient()
for t in ['clubes','equipos','jornadas','partidos','inscripciones_grupo','clasificaciones']:
    print(t, len(db.select_all(t, 'id')))
"
```

Expected rough minimums (2025/26 FMV season):

| Table               | Min rows |
|---------------------|----------|
| clubes              | 100      |
| equipos             | 300      |
| jornadas            | 1700     |
| partidos            | 6000     |
| inscripciones_grupo | 1200     |
| clasificaciones     | 1100     |

Then run the test suite — parity tests auto-skip when `fmv_groups` is empty and pass when data is present:

```bash
cd vb-hub
npm test
```

