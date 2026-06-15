# vb-hub: Multi-Federation Canonical Schema Migration

## Context

The current `fmv_*` tables are a direct mirror of the Federación Madrileña de Voleibol (FMV) API.
They cannot support multi-federation ingestion: external text PKs collide across sources, there are no
`federaciones` or `temporadas` entities, club identity is lost (stored as free text in fixtures), and
`club_profiles` is anchored to FMV club IDs.

The goal is a federation-agnostic canonical schema that can ingest all Spanish federation data into a
single model, while keeping the existing FMV-powered UI running without interruption throughout the transition.

**Guiding principle:** nothing breaks until its replacement is validated. The `fmv_*` tables continue
to be written to and served until Phase 5.

---

## Data Model

```mermaid
erDiagram
    federaciones {
        uuid id PK
        text codigo UK
        text nombre
        text api_base
        text logo_url_externo
        text logo_url
    }

    temporadas {
        uuid id PK
        text nombre UK
        date fecha_inicio
        date fecha_fin
    }

    categorias {
        uuid id PK
        text nombre
        text genero
        text tipo
    }

    clubes {
        uuid id PK
        uuid federacion_id FK
        text nombre
        text localidad
        text logo_url_externo
        text logo_url
    }

    club_alias {
        uuid id PK
        uuid club_id FK
        text alias
        text fuente
    }

    equipos {
        uuid id PK
        uuid club_id FK
        uuid temporada_id FK
        text nombre_comercial
        text color_local
        text color_visitante
    }

    equipo_alias {
        uuid id PK
        uuid equipo_id FK
        text alias
        text fuente
    }

    competiciones {
        uuid id PK
        uuid federacion_id FK
        uuid temporada_id FK
        uuid categoria_id FK
        text nombre
        text external_id
        text logo_url_externo
        text logo_url
    }

    fases {
        uuid id PK
        uuid competicion_id FK
        text nombre
        int orden
        text tipo_sistema
        text external_id
    }

    grupos {
        uuid id PK
        uuid fase_id FK
        text nombre
        text external_id
    }

    inscripciones_grupo {
        uuid id PK
        uuid grupo_id FK
        uuid equipo_id FK
    }

    jornadas {
        uuid id PK
        uuid grupo_id FK
        int numero
        date fecha_teorica
        text external_id
    }

    partidos {
        uuid id PK
        uuid jornada_id FK
        uuid equipo_local_id FK
        uuid equipo_visitante_id FK
        timestamptz fecha_real
        text pabellon
        text estado
        text fuente
        text external_id
        timestamptz synced_at
        int sets_local
        int sets_visitante
        jsonb marcadores
    }

    clasificaciones {
        uuid id PK
        uuid grupo_id FK
        uuid equipo_id FK
        int posicion
        int puntos
        int jugados
        int ganados
        int perdidos
        int sets_favor
        int sets_contra
        int puntos_favor
        int puntos_contra
        timestamptz computed_at
    }

    tracked_fixtures {
        uuid id PK
        uuid partido_id FK
        uuid tracked_by_user_id FK
        text estado
        timestamptz created_at
    }

    federaciones ||--o{ clubes : "registra"
    federaciones ||--o{ competiciones : "organiza"
    temporadas ||--o{ competiciones : "abarca"
    temporadas ||--o{ equipos : "abarca"
    categorias ||--o{ competiciones : "define"
    clubes ||--o{ equipos : "tiene"
    clubes ||--o{ club_alias : "conocido como"
    equipos ||--o{ equipo_alias : "conocido como"
    equipos ||--o{ inscripciones_grupo : "participa en"
    equipos ||--o{ clasificaciones : "figura en"
    competiciones ||--o{ fases : "estructura"
    fases ||--o{ grupos : "contiene"
    grupos ||--o{ inscripciones_grupo : "incluye"
    grupos ||--o{ jornadas : "divide"
    grupos ||--o{ clasificaciones : "genera"
    jornadas ||--o{ partidos : "programa"
    equipos ||--o{ partidos : "juega como local"
    equipos ||--o{ partidos : "juega como visitante"
    partidos ||--o{ tracked_fixtures : "referenciado en"
```

> `tracked_fixtures` is shown with its migration-relevant fields only (`partido_id` FK replacing `fmv_match_id`).
> Its full definition — operator broadcast data, `set_results`, `match_stats`, and `match_streams` child tables —
> is outside the scope of this migration.

## Target Schema

### Organization

```sql
federaciones (
  id                uuid PK,
  codigo            text UNIQUE NOT NULL,   -- 'FMV', 'FAVB', 'FCVb'
  nombre            text NOT NULL,
  api_base          text,
  logo_url_externo  text,                   -- scraped from federation website, may rot
  logo_url          text,                   -- managed override in R2, takes precedence
  created_at        timestamptz NOT NULL DEFAULT now()
)

temporadas (
  id           uuid PK,
  nombre       text UNIQUE NOT NULL,    -- '2025/2026'
  fecha_inicio date NOT NULL,
  fecha_fin    date NOT NULL
)

categorias (
  id      uuid PK,
  nombre  text NOT NULL,               -- 'Sénior', 'Cadete', 'Infantil'
  genero  text NOT NULL CHECK (genero IN ('Masculino', 'Femenino', 'Mixto')),
  tipo    text NOT NULL CHECK (tipo IN ('Pista', 'Playa', 'Nieve'))
)
```

### Clubs & Teams

```sql
-- logo_url_externo: scraped from the federation website, populated automatically, may rot.
-- logo_url: managed copy in Cloudflare R2, set via admin upload. App always prefers
-- logo_url when set; falls back to logo_url_externo. Equipos inherit from clubes — no
-- separate logo per team unless a manual override is ever needed.
clubes (
  id                uuid PK,
  federacion_id     uuid NOT NULL REFERENCES federaciones(id) ON DELETE RESTRICT,
  nombre            text NOT NULL,
  localidad         text,
  logo_url_externo  text,
  logo_url          text,
  created_at        timestamptz NOT NULL DEFAULT now()
)

-- Variant names as they appear in each source system.
-- The normalizer resolves raw scraped text to a club_id.
-- Each alias is resolved once and persisted; Levenshtein only runs on unknowns.
club_alias (
  id       uuid PK,
  club_id  uuid NOT NULL REFERENCES clubes(id) ON DELETE CASCADE,
  alias    text NOT NULL,
  fuente   text NOT NULL,             -- 'fmv', 'favb', 'manual'
  UNIQUE (alias, fuente)
)

-- One row per team per season. Both nombre_comercial and colors are sponsor-driven
-- and can change together between seasons.
equipos (
  id               uuid PK,
  club_id          uuid NOT NULL REFERENCES clubes(id) ON DELETE RESTRICT,
  temporada_id     uuid NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
  nombre_comercial text NOT NULL,
  color_local      text,
  color_visitante  text
)

-- Variant commercial names as they appear in fixtures from each source system.
equipo_alias (
  id         uuid PK,
  equipo_id  uuid NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
  alias      text NOT NULL,
  fuente     text NOT NULL,
  UNIQUE (alias, fuente)
)
```

### Competition Hierarchy

```sql
-- logo_url applies especially to RFEVB/esvoley competitions and private tournament
-- organizers who supply their own commercial branding.
competiciones (
  id                uuid PK,
  federacion_id     uuid NOT NULL REFERENCES federaciones(id) ON DELETE RESTRICT,
  temporada_id      uuid NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
  categoria_id      uuid NOT NULL REFERENCES categorias(id) ON DELETE RESTRICT,
  nombre            text NOT NULL,
  external_id       text,
  logo_url_externo  text,
  logo_url          text,
  UNIQUE (federacion_id, temporada_id, external_id)
)

fases (
  id              uuid PK,
  competicion_id  uuid NOT NULL REFERENCES competiciones(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  orden           integer NOT NULL,
  tipo_sistema    text NOT NULL CHECK (tipo_sistema IN ('Liga', 'Eliminatoria')),
  external_id     text
)

grupos (
  id           uuid PK,
  fase_id      uuid NOT NULL REFERENCES fases(id) ON DELETE CASCADE,
  nombre       text NOT NULL,
  external_id  text
)

inscripciones_grupo (
  id         uuid PK,
  grupo_id   uuid NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  equipo_id  uuid NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
  UNIQUE (grupo_id, equipo_id)
)
```

### Calendar & Results

```sql
jornadas (
  id             uuid PK,
  grupo_id       uuid NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  numero         integer NOT NULL,
  fecha_teorica  date,
  external_id    text
)

partidos (
  id                   uuid PK,
  jornada_id           uuid NOT NULL REFERENCES jornadas(id) ON DELETE CASCADE,
  equipo_local_id      uuid REFERENCES equipos(id) ON DELETE SET NULL,
  equipo_visitante_id  uuid REFERENCES equipos(id) ON DELETE SET NULL,
  fecha_real           timestamptz,
  pabellon             text,
  estado               text NOT NULL CHECK (estado IN ('Programado','Jugado','Aplazado','Suspendido')),
  fuente               text NOT NULL,     -- 'fmv', 'favb', 'fcvb'
  external_id          text,
  synced_at            timestamptz,
  sets_local           integer,           -- NULL until estado = 'Jugado'
  sets_visitante       integer,
  marcadores           jsonb,             -- [{set:1,local:25,visitante:20}, ...]
  UNIQUE (fuente, external_id),
  CHECK (
    (estado = 'Jugado') = (sets_local IS NOT NULL)
  )
)

-- Nullable team IDs allow creating empty knockout brackets before prior-phase
-- results are known.
-- Score columns are NULL until estado transitions to 'Jugado'.
```

### Standings Cache

Standings are computed from the score columns on `partidos`. This table is a cache refreshed asynchronously
whenever a partido transitions to `Jugado`. Never treat it as a source of truth.

```sql
clasificaciones (
  id              uuid PK,
  grupo_id        uuid NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  equipo_id       uuid NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
  posicion        integer NOT NULL DEFAULT 0,
  puntos          integer NOT NULL DEFAULT 0,
  jugados         integer NOT NULL DEFAULT 0,
  ganados         integer NOT NULL DEFAULT 0,
  ganados3        integer NOT NULL DEFAULT 0,
  ganados2        integer NOT NULL DEFAULT 0,
  perdidos        integer NOT NULL DEFAULT 0,
  perdidos1       integer NOT NULL DEFAULT 0,
  perdidos0       integer NOT NULL DEFAULT 0,
  sets_favor      integer NOT NULL DEFAULT 0,
  sets_contra     integer NOT NULL DEFAULT 0,
  puntos_favor    integer NOT NULL DEFAULT 0,
  puntos_contra   integer NOT NULL DEFAULT 0,
  computed_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (grupo_id, equipo_id)
)
```

### Notes on `tracked_fixtures`

The existing `tracked_fixtures` table currently links to FMV via a text `fmv_match_id` column.
In Phase 4 this column is replaced with a nullable `partido_id uuid REFERENCES partidos(id) ON DELETE SET NULL`.
The match record survives even if federation data is later purged.

---

## Logo Management

### Field design

Three entities carry logos: `federaciones`, `competiciones`, and `clubes`. Each has two fields:

| Field | Populated by | Purpose |
|---|---|---|
| `logo_url_externo` | Scraper (automatic) | URL found on the federation website. May rot or be low quality. Used as fallback. |
| `logo_url` | Admin upload (manual) | Managed copy, takes precedence over `logo_url_externo` when set. |

`equipos` inherit their logo from `clubes` — there is no separate logo per team. The app
resolution order is always: `equipo → club.logo_url ?? club.logo_url_externo`.

### Storage: Cloudflare R2 *(to be studied in depth before implementation)*

Cloudflare R2 is the recommended storage provider for managed (`logo_url`) copies. Key facts:

- **Free tier:** 10 GB storage, 10M reads/month, egress always free (no bandwidth charges ever)
- **Why not Supabase Storage:** 1 GB free tier is too small for thousands of club logos at
  scale across all Spanish federations (~15,000 clubs × ~50 KB = ~750 MB)
- **Why not Vercel Blob:** 1 GB storage, 10 GB bandwidth/month — same constraint
- **R2 advantage:** 10× more storage than either alternative, zero egress, S3-compatible API

**How it would work:**

R2 is an S3-compatible object store. Files are organized by entity type:
```
logos/
  federaciones/<federacion_id>.webp
  competiciones/<competicion_id>.webp
  clubes/<club_id>.webp
```

WebP format is recommended — typically 30–70% smaller than PNG, bringing the 750 MB
estimate down significantly and keeping usage well within the 10 GB free tier.

**Configuration steps (when ready to implement):**
1. Create a Cloudflare account and an R2 bucket named `logos` (or similar)
2. Enable public access on the bucket — Cloudflare assigns an `*.r2.dev` subdomain for dev;
   connect a custom domain for production (e.g. `cdn.yourdomain.com` via Cloudflare DNS, free)
3. Create an R2 API token with write access; store as `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY` in GitHub Actions secrets and Vercel env vars
4. Add `NEXT_PUBLIC_CDN_BASE_URL` env var pointing to the public bucket URL —
   the app constructs logo URLs as `${CDN_BASE_URL}/clubes/<club_id>.webp`

**How logos enter R2:**

- *Scraped logos* (`logo_url_externo`): the importer writes the source URL to the DB only.
  It does not download or upload to R2. This keeps the sync fast and R2 storage lean.
- *Managed logos* (`logo_url`): uploaded via an admin panel in vb-hub (to be built).
  The admin UI calls a Next.js API route that proxies the upload to R2 using the S3 SDK
  with the R2 credentials. The resulting public URL is saved to `logo_url`.
- *Migration of existing logos* from `socketio-server/images/`: one-off Python script
  (`importers/tools/migrate_logos.py`) downloads each image, converts to WebP, uploads to
  R2, and writes the resulting URL to `clubes.logo_url` for the matching club. The
  Levenshtein normalizer maps existing filenames to canonical `club_id`s.

**Where R2 integration touches the codebase:**
- `importers/shared/r2_client.py` ← NEW (when R2 is adopted): boto3/s3transfer wrapper
  for upload operations, used by `migrate_logos.py` and the admin upload route
- `src/app/api/admin/logos/route.ts` ← NEW: admin upload endpoint, proxies to R2
- `src/services/canonical/queries.ts`: logo resolution — `COALESCE(logo_url, logo_url_externo)`
  in all queries that return club/competition/federation data

**This section is a forward-looking note. R2 configuration and the admin upload UI are not
part of the current migration phases and should be planned separately once the canonical
schema is live.**

---

## Repository Structure

```
vb-hub/
  importers/                  ← NEW: Python scraper/ETL package
    requirements.txt          ← kept here, NOT at vb-hub root (Vercel would detect it)
    shared/
      client.py               ← Supabase client + upsert helpers
      normalizer.py           ← club/team alias resolution + Levenshtein fallback
      models.py               ← dataclasses mirroring canonical schema
      base.py                 ← FederationImporter abstract base class
      r2_client.py            ← Cloudflare R2 upload wrapper (added when R2 is adopted)
    fmv/
      etl.py                  ← Phase 1: reads fmv_* tables, writes canonical
      sync.py                 ← Phase 3+: reads FMV API, writes canonical directly
    tools/
      migrate_logos.py        ← one-off: migrates socketio-server/images/ to R2
  src/
    services/
      fmv/                    ← existing, untouched until Phase 5
      fmv-db/                 ← existing, untouched until Phase 5
      canonical/              ← NEW in Phase 2
        types.ts
        queries.ts
  .github/
    workflows/
      fmv-sync.yml            ← NEW in Phase 3: cron via GitHub Actions
  .vercelignore               ← add `importers/` entry
```

All federation importers are Python and follow the same contract regardless of whether
the source is a JSON API (FMV) or HTML scraping (all other federations):

```python
# importers/shared/base.py
class FederationImporter:
    def sync_temporada(self) -> SyncResult: ...
    def sync_calendario(self) -> SyncResult: ...
    def sync_resultados(self) -> SyncResult: ...
    def sync_clasificaciones(self) -> SyncResult: ...
```

Manual invocation from the terminal:
```bash
cd vb-hub/importers
python -m fmv.sync resultados
```

Scheduled and manual invocation via GitHub Actions — a single `.github/workflows/sync.yml`
covering all federations, with a `workflow_dispatch` trigger exposing federation + tier
inputs as a dropdown in the GitHub UI.

---

## Phases

### Phase 0 — Canonical Schema (zero breakage)

**Goal:** canonical tables exist in the database, empty.

**Actions:**
1. Create `supabase/migrations/XXXXXXXX_canonical_schema.sql` with all tables above.
2. Add RLS policies (public read, admin write) mirroring existing `fmv_*` policies.
3. Seed `federaciones`, `temporadas`, `categorias` manually (these are not scraped).

**Affected files:**
- `supabase/migrations/XXXXXXXX_canonical_schema.sql` ← new

**Rollback:** drop the migration.

---

### Phase 1 — ETL: `fmv_*` → Canonical

**Goal:** canonical tables fully populated from existing `fmv_*` data. No HTTP calls, no risk.

**ETL insertion order** (respects FK dependencies):
```
clubes          ← fmv_clubs
                   logo_url_externo ← fmv_clubs (img field if present)
                   logo_url         ← club_profiles.logo_url (existing managed overrides)
club_alias      ← fmv_clubs.nombre (fuente='fmv')
equipos         ← fmv_fixtures equipo_local/visitante grouped by club + temporada
                   color_local      ← club_profiles.home_shirt_color
                   color_visitante  ← club_profiles.away_shirt_color
equipo_alias    ← same commercial names (fuente='fmv')
competiciones   ← fmv_competitions + fmv_season_divisions (collapsed — season_divisions = competiciones)
                   logo_url_externo / logo_url ← NULL initially, populated manually post-migration
fases           ← fmv_phases
grupos          ← fmv_groups
jornadas        ← fmv_jornadas
inscripciones   ← inferred from fmv_fixtures (which teams appear in each group)
partidos        ← fmv_fixtures (scores merged in: sets_local/visitante/marcadores populated WHERE estado = 'Jugado')
clasificaciones ← fmv_standings
```

The most delicate step is equipo resolution: `fmv_*` stores team names as free text per fixture,
not as entities. The ETL groups by `(club_id, temporada_id, nombre_comercial)` to produce unique rows.

**Affected files:**
- `importers/fmv/etl.py` ← new
- `importers/shared/client.py` ← new
- `importers/shared/models.py` ← new
- `importers/requirements.txt` ← new

**Rollback:** `TRUNCATE` all canonical tables in reverse FK order.

---

### Phase 2 — Canonical Read Layer

**Goal:** TypeScript query functions against canonical tables, tested for parity with `fmv-db`.
Nothing connected to the UI yet.

**Affected files:**
- `src/services/canonical/types.ts` ← new
- `src/services/canonical/queries.ts` ← new

Function mapping:

| `fmv-db/queries.ts` | `canonical/queries.ts` | Notes |
|---|---|---|
| `getCompeticionesFromDb()` | `getCompeticiones()` | |
| `getDivisionesFromDb()` | — | Concept absorbed into `getCompeticiones()` |
| `getFasesFromDb()` | `getFases()` | |
| `getGruposFromDb()` | `getGrupos()` | |
| `getDatosGrupoFromDb()` | `getDatosGrupo()` | |
| `getJornadasFromDb()` | `getJornadas()` | |
| `getJornadaActualFromDb()` | `getJornadaActual()` | |
| `getFixturesByJornadaFromDb()` | `getPartidosByJornada()` | |
| `getClasificacionFromDb()` | `getClasificacion()` | |

Parity tests compare output of each pair for the same `grupoId`. These tests are the
go/no-go gate for Phase 4.

**Rollback:** delete new files.

---

### Phase 3 — Python FMV Sync Writes to Canonical

**Goal:** replace the TypeScript FMV sync with a Python importer that writes directly to
canonical tables. This phase is simultaneously the canonical-schema migration and the
language migration — the TypeScript sync is rewritten once, in Python, targeting the new
schema. It is not rewritten twice.

The TypeScript sync continues writing to `fmv_*` in parallel until Phase 5 as a safety net.

**Why Python for FMV even though it has a JSON API:** FMV is the only federation with a
clean JSON API. Every other Spanish federation will require HTML parsing. Moving FMV to
Python now means all importers share one language, one base class, one set of dependencies,
and one GitHub Actions workflow. The cost of the FMV rewrite is low; the long-term
consistency is high.

**Actions:**
1. Write `importers/shared/base.py` — `FederationImporter` abstract base class with the
   four sync tiers as the standard contract.
2. Write `importers/shared/client.py` — Supabase client + upsert helpers.
3. Write `importers/shared/normalizer.py` — club/team alias resolution, Levenshtein fallback.
4. Write `importers/shared/models.py` — dataclasses mirroring canonical schema.
5. Write `importers/fmv/sync.py` — FMV importer extending `FederationImporter`, using
   `httpx` for the JSON API. Implements the same four tiers as the TypeScript sync:
   `sync_temporada`, `sync_calendario`, `sync_resultados`, `sync_clasificaciones`.
   During `sync_temporada`, scrapes `logo_url_externo` for clubs and competitions from
   FMV's image fields and writes them to canonical tables. Does not touch `logo_url`
   (managed field, written only via admin upload).
6. Add `.github/workflows/sync.yml` — single workflow covering all federations.
   Scheduled crons per tier; `workflow_dispatch` with federation + tier inputs for
   manual triggering from the GitHub UI.
7. Add `importers/` to `.vercelignore`.
8. The existing `/api/admin/sync` TypeScript endpoint is left untouched for use as an
   emergency manual trigger during the transition.

**GitHub Actions workflow — manual trigger:**
```yaml
on:
  schedule:
    - cron: '0 */2 * * *'   # resultados every 2h
    - cron: '0 8 * * 1'     # calendario every Monday
    - cron: '0 0 1 8 *'     # temporada once a year at season start
  workflow_dispatch:
    inputs:
      federation:
        type: choice
        options: [fmv]       # extended as new federations are added
      tier:
        type: choice
        options: [temporada, calendario, resultados, clasificaciones]
```

**Affected files:**
- `importers/shared/base.py` ← new
- `importers/shared/client.py` ← new
- `importers/shared/normalizer.py` ← new
- `importers/shared/models.py` ← new
- `importers/fmv/sync.py` ← new
- `importers/requirements.txt` ← new
- `.github/workflows/sync.yml` ← new
- `.vercelignore` ← add `importers/`

**Rollback:** disable the GitHub Actions workflow.

---

### Phase 4 — UI Flip

**Goal:** all API routes and pages read from canonical tables. First phase with user-visible risk —
parity tests from Phase 2 are the safety net.

**API routes — swap query function, keep same URL path:**

| File | Change |
|---|---|
| `src/app/api/fmv/competiciones/route.ts` | → `getCompeticiones()` |
| `src/app/api/fmv/fases/route.ts` | → `getFases()` |
| `src/app/api/fmv/grupos/route.ts` | → `getGrupos()` |
| `src/app/api/fmv/fixtures/route.ts` | → `getPartidosByJornada()` |
| `src/app/api/fmv/clasificacion/route.ts` | → `getClasificacion()` |
| `src/app/api/fmv/jornada-actual/route.ts` | → `getJornadaActual()` |
| `src/app/api/fmv/competition-types/route.ts` | **delete** — concept replaced by `categorias` |
| `src/app/api/fmv/divisiones/route.ts` | **delete** — concept absorbed into `competiciones` |

**Pages:**
- `src/app/(public)/ligas/page.tsx` → `getCompeticiones()`
- `src/app/(public)/ligas/[grupoId]/page.tsx` → canonical query functions
- `src/app/(public)/equipos/page.tsx` → `getCompeticiones()`
- `src/app/(auth)/onboarding/page.tsx` → `getCompeticiones()`

**Match tracking:**
- `src/app/api/matches/route.ts` → `fmv_match_id text` column replaced with
  `partido_id uuid REFERENCES partidos(id) ON DELETE SET NULL`
- New migration: `supabase/migrations/XXXXXXXX_tracked_fixtures_canonical_fk.sql`

**Rollback:** revert imports to `fmv-db` functions (single-commit revert).

---

### Phase 5 — Retire `fmv_*`

**Prerequisites:**
- UI has completed at least one full sync cycle (season + results) on canonical without errors.
- `grep -r 'fmv_' src/` returns zero results.

**Actions:**
1. Delete `src/services/fmv-db/` and `src/services/fmv/`.
2. Remove or repurpose `/api/admin/sync` TypeScript endpoint.
3. Run `supabase/migrations/XXXXXXXX_drop_fmv_tables.sql` — drops in reverse FK order:
   `fmv_standings`, `fmv_fixtures`, `fmv_jornadas`, `fmv_groups`, `fmv_phases`,
   `fmv_season_divisions`, `fmv_competitions`, `fmv_competition_types`, `fmv_clubs`,
   `club_profiles`.

**This is the point of no return.** Only execute once Phase 4 has been stable for at least one
full sync cycle.

---

## Risk Summary

| Phase | User-visible risk | Rollback |
|---|---|---|
| 0 — Schema | None | Drop migration |
| 1 — ETL | None | Truncate canonical tables |
| 2 — Read layer | None | Delete new files |
| 3 — Sync to canonical | None (fmv_* still active) | Disable GitHub Action |
| 4 — UI flip | **Medium** — only user-visible risk | Revert to fmv-db imports |
| 5 — Retire fmv_* | Low if Phase 4 stable | **No rollback — point of no return** |

## What is never deleted by CASCADE

| Table | Why |
|---|---|
| `clubes` | Canonical identity built and curated manually |
| `club_alias` | Accumulated normalization work — expensive to rebuild |
| `equipo_alias` | Same |
| `tracked_fixtures` | User-generated data |
| `federaciones` / `categorias` | Static reference data |

Purging old seasons (`DELETE FROM temporadas WHERE fecha_fin < now() - interval '5 years'`)
cascades cleanly through the entire competition hierarchy. Run annually as a GitHub Actions job
or manually from the Supabase dashboard when storage becomes a concern.
