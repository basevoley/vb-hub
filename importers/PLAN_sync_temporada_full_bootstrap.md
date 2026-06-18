# Plan: make sync_temporada a full bootstrap (parity with TS syncSeason)

## Goal

`sync_temporada` should reproduce the same DB state as the TypeScript `syncSeason`
in a single run on an empty database, without requiring the other three tiers
(`sync_calendario`, `sync_resultados`, `sync_clasificaciones`) to complete the picture.

## Background

`syncSeason` (TS, `src/services/fmv-db/sync/season.ts`) does everything in one
per-group pass: hierarchy + clubs + standings + jornadas + all fixtures. Total
~6 700 API calls.

The current Python `sync_temporada` only covers hierarchy + club discovery (~1 080
calls). Reconstructing a full DB requires running all four Python tiers, but
`sync_calendario` has a `_future_grupo_ids()` filter that skips finished-season
groups — so an off-season bootstrap is currently broken.

## API call parity target

| Step                          | TS syncSeason | After this plan |
|-------------------------------|---------------|-----------------|
| Hierarchy traversal           | ~570          | ~570            |
| `getClasificacionGrupo`/group | 511           | 511 (cached)    |
| `getJornadasGrupo`/group      | 511           | 511             |
| `getPartidosByJornada`/jornada| ~5 110        | ~5 110          |
| **Total**                     | **~6 700**    | **~6 700**      |

## Implementation steps

### Step 1 — Cache standings in `_sync_clubs_from_all_grupos`

File: `importers/fmv/sync.py`

Add instance dict before the loop:
```python
self._standings_cache: dict[str, list[dict]] = {}  # fmv_grupo_id → raw standings rows
```

After fetching standings per group, store them:
```python
standings = self._get(EP_CLASIFICACION, {"grupoId": g["fmv_id"]}) or []
self._standings_cache[g["fmv_id"]] = standings   # ← add this line
```

This eliminates the second `getClasificacionGrupo` pass that `sync_clasificaciones`
would otherwise make.

### Step 2 — New method `_sync_jornadas_partidos_clasificaciones`

Add after `_sync_competition_hierarchy`. Called only from `sync_temporada`.
Requires `_grupo_map` to be populated (so must run after Step 3's orchestration
change).

```python
def _sync_jornadas_partidos_clasificaciones(self) -> SyncResult:
    """Per-group pass: upsert clasificaciones (from cache), jornadas, and
    all partidos. Equivalent to the TS syncSeason per-group loop.
    Called only from sync_temporada — uses _standings_cache populated by
    _sync_clubs_from_all_grupos to avoid a second getClasificacionGrupo pass.
    """
    result = SyncResult()
    now = datetime.now(timezone.utc)

    for g in self._all_grupos:
        fmv_grupo_id = g["fmv_id"]
        grupo_uuid = self._grupo_map.get(fmv_grupo_id)
        if not grupo_uuid:
            continue   # no categoria match — was skipped in hierarchy

        # ── Clasificaciones (from cache — no extra API call) ──────────────
        for r in self._standings_cache.get(fmv_grupo_id, []):
            fmv_club_id = str(r.get("club_Id", ""))
            nombre = r.get("nombre", "")
            club_uuid = self._club_map.get(fmv_club_id)
            if not club_uuid:
                try:
                    club_uuid = self._normalizer.resolve(nombre, FUENTE)
                except ValueError:
                    result.errors += 1
                    continue
            equipo_uuid = self._equipo_map.get((club_uuid, nombre))
            if not equipo_uuid:
                equipo_uuid = self._get_or_create_equipo(club_uuid, nombre)
                if not equipo_uuid:
                    result.errors += 1
                    continue
            self._add_inscripcion(grupo_uuid, equipo_uuid)
            clasificacion = Clasificacion(
                grupo_id=grupo_uuid,
                equipo_id=equipo_uuid,
                posicion=_int(r.get("posicion")),
                puntos=_int(r.get("puntos")),
                jugados=_int(r.get("jugados")),
                ganados=_int(r.get("ganados")),
                ganados3=_int(r.get("ganados3")),
                ganados2=_int(r.get("ganados2")),
                perdidos=_int(r.get("perdidos")),
                perdidos1=_int(r.get("perdidos1")),
                perdidos0=_int(r.get("perdidos0")),
                sets_favor=_int(r.get("sets_a_favor")),
                sets_contra=_int(r.get("sets_en_contra")),
                puntos_favor=_int(r.get("puntos_a_favor")),
                puntos_contra=_int(r.get("puntos_en_contra")),
                computed_at=now,
            )
            self.db.upsert_clasificacion(clasificacion)
            result.inserted += 1

        # ── Jornadas + partidos ───────────────────────────────────────────
        try:
            jornadas_data = self._get(EP_JORNADAS, {"grupoId": fmv_grupo_id}) or []
        except httpx.HTTPError:
            result.errors += 1
            continue

        for j in jornadas_data:
            jornada_fmv_id = str(j["id"])
            jornada = Jornada(
                grupo_id=grupo_uuid,
                numero=_int(j.get("numero")),
                fecha_teorica=_parse_date(j.get("fecha")),
                external_id=jornada_fmv_id,
            )
            row = self.db.upsert_jornada(jornada)
            jornada_uuid = uuid.UUID(row["id"])
            self._jornada_map[jornada_fmv_id] = jornada_uuid
            self._register_jornada_grupo(jornada_uuid, grupo_uuid)
            result.inserted += 1

            try:
                partidos_data = self._get(EP_PARTIDOS_JORNADA, {"jornadaId": jornada_fmv_id}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            for p in partidos_data:
                try:
                    self._upsert_partido(p, jornada_uuid, scores_only=False)
                    result.inserted += 1
                except Exception:
                    result.errors += 1

    return result
```

### Step 3 — Update `sync_temporada` orchestration

Replace the current two-step call:
```python
r_clubs = self._sync_clubs_from_all_grupos()
r_comps = self._sync_competition_hierarchy(categoria_map)
```

With three steps:
```python
r_clubs = self._sync_clubs_from_all_grupos()         # fetches + caches standings
r_comps = self._sync_competition_hierarchy(categoria_map)  # builds _grupo_map
r_data  = self._sync_jornadas_partidos_clasificaciones()   # uses cache + fetches jornadas/partidos
result.inserted += r_clubs.inserted + r_comps.inserted + r_data.inserted
result.errors   += r_clubs.errors   + r_comps.errors   + r_data.errors
```

### Step 4 — Update sync_temporada docstring

State that a single run fully bootstraps the DB (hierarchy + clubs + jornadas +
partidos + clasificaciones) and that the other three tiers are for incremental
updates only.

Note: `LOCAL_DB_RESTORE.md` documents the ETL path (snapshot → etl.py → patches)
which remains the preferred fast restore. The Python importer bootstrap is a
separate option (live API, ~10–15 min) and should be added as a new section
("Option C") rather than replacing the existing steps.

## What stays unchanged

- `sync_calendario` — incremental weekly, active groups only, played guard
- `sync_resultados` — incremental match-day, ±7d window
- `sync_clasificaciones` — quick standalone standings refresh (still valid; just
  no longer required after sync_temporada)

## Testing after implementation

```bash
# 1. Reset local DB
cd vb-hub && npx supabase db reset --local

# 2. Apply seed (Phase 0 — federaciones, temporadas, categorias)
# (migrations run automatically on reset)

# 3. Restore fmv_* mirror
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -f supabase/fmv_seed.sql   # not needed — sync_temporada hits API directly

# 4. Run bootstrap
cd importers
TEMPORADA='2025/2026' \
SUPABASE_URL=http://127.0.0.1:54321 \
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9... \
  python -m fmv.sync temporada

# 5. Verify row counts (expected minimums from LOCAL_DB_RESTORE.md)
python -c "
from shared.client import SupabaseClient
db = SupabaseClient()
for t in ['clubes','equipos','competiciones','fases','grupos','jornadas',
          'partidos','inscripciones_grupo','clasificaciones']:
    print(t, len(db.select_all(t, 'id')))
"

# 6. Run parity tests
cd .. && npm test
```

## Key files

| File | Change |
|------|--------|
| `importers/fmv/sync.py` | Steps 1–3 above |
| `LOCAL_DB_RESTORE.md` | Step 4 — simplify bootstrap sequence |
