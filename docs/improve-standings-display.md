> **Status (2026-12-02): implemented, with gaps.** Delivered in commit `34788c3`
> ("feat(vb-hub): show standings at selected jornada with position change indicators").
> Verified by reading the code only; the tests and the page were not run.
>
> **Implemented as planned:** `categories.ts` (`STANDARD_CATEGORIES`), `getClasificacionAtJornada`,
> exported `fetchEquiposWithClubs`, `GrupoMeta.categoria`, `isFlat2`, `prevJornada` (`filter(...).at(-1)`),
> `prevPositionMap` with ▲/▼ indicators, the "tras jornada N" label and the empty-state message.
>
> **Differs from the plan:**
> - Two queries (`jornadas` ids, then `partidos` via `.in('jornada_id', ...)`) instead of the single
>   joined query in section 3, so one extra DB round-trip per call.
> - `unstable_cache` (section 4, step 6) was not implemented.
>
> **Tests (`getClasificacionAtJornada.test.ts`, 9 tests) not covering items from section 7:**
> sets-ratio tiebreak, non-contiguous jornada numbers, exclusion of `Aplazado`/`Suspendido`
> matches (the query filters `estado = 'Jugado'`, but nothing tests it) and the previous-position delta.
>
> **Still open:** the "confirm `partidos` is reliably populated" check, which is a data question.
>
> The original plan follows unchanged.

---

# Plan: Per-jornada historical standings

## Context

The group detail page (`/ligas/[grupoId]`) shows a single static standings table sourced from the `clasificaciones` DB table, which always reflects the latest known state. Users have no way to see where teams stood after a specific earlier jornada.

There is no `jornada_id` column on `clasificaciones` (unique constraint is `(grupo_id, equipo_id)`), and adding one would require importer changes across two federations. Instead, standings can be computed on-the-fly from the `partidos` data already in the DB, which contains all played results including set scores via `marcadores`.

The jornada navigation UI already exists (`?j={jornadaId}` URL param, numbered buttons). The only addition needed is: when a non-latest jornada is selected, compute standings from results up to and including that jornada's number instead of reading from `clasificaciones`.

> **Before starting implementation:** confirm that the canonical `partidos` table is reliably populated by the Phase 2 importer (referenced in `src/services/canonical/__tests__/parity.test.ts`). The `.github/workflows/` directory only contains workflows for the fmv-db legacy schema. If `partidos` is stale or infrequently synced the on-the-fly computation will silently return wrong standings.

---

## Points systems

Two systems exist depending on category:

- **Standard** (`Senior`, `Junior`, `Juvenil`): 3-0 or 3-1 win → 3 pts / 0 pts; 3-2 win → 2 pts / 1 pt
- **Flat-2** (all other categories: `Cadete`, `Infantil`, `Alevin`, `Benjamin`): any win → 2 pts / 1 pt regardless of sets

The category name is available by extending the `getGrupoMeta` Supabase query to include `categorias(nombre)` via the `competiciones` join. Add a `categoria` field to the `GrupoMeta` interface and pass it down to `getClasificacionAtJornada`. No schema change needed.

```ts
// src/services/canonical/categories.ts  ← create this file
export const STANDARD_CATEGORIES = new Set(['Senior', 'Junior', 'Juvenil']);
```

Import and use in `page.tsx`:
```ts
import { STANDARD_CATEGORIES } from '@/services/canonical/categories';
const isFlat2 = !STANDARD_CATEGORIES.has(grupoMeta.categoria);
```

The `getGrupoMeta` query change is small: add `, categoria:categorias(nombre)` to the `competiciones` select fragment.

---

## Files to change

- `src/services/canonical/categories.ts` — new file; export `STANDARD_CATEGORIES`
- `src/services/canonical/queries.ts` — add `getClasificacionAtJornada`, export `fetchEquiposWithClubs`
- `src/app/(public)/ligas/[grupoId]/page.tsx` — wire conditional standings fetch, add label
- `src/services/canonical/__tests__/getClasificacionAtJornada.test.ts` — new unit test file (required before merging)

---

## 1. `categories.ts` — new shared constants file

Create `src/services/canonical/categories.ts`:

```ts
export const STANDARD_CATEGORIES = new Set(['Senior', 'Junior', 'Juvenil']);
```

Do not inline this in `page.tsx`. Any future standings page, score tracker, or API route will import from here.

---

## 2. `queries.ts` — export `fetchEquiposWithClubs`

Change `async function fetchEquiposWithClubs` to `export async function fetchEquiposWithClubs`. No other change.

---

## 3. `queries.ts` — add `getClasificacionAtJornada`

```ts
export async function getClasificacionAtJornada(
  supabase: SupabaseClient,
  grupoId: string,
  upToJornadaNumero: number,
  isFlat2: boolean,
): Promise<EnrichedClasificacionRow[]>
```

`isFlat2` is derived in `page.tsx` from `grupoMeta.categoria` and passed in. The function has no DB dependency on `clasificaciones`.

### Logic

**A+B. Fetch played partidos in one query (collapsed join):**

Join through the FK instead of a two-step fetch. This saves one DB round-trip per call:

```ts
const { data: partidosData } = await supabase
  .from('partidos')
  .select('equipo_local_id, equipo_visitante_id, sets_local, sets_visitante, jornada:jornadas!inner(numero)')
  .eq('jornada.grupo_id', grupoId)
  .lte('jornada.numero', upToJornadaNumero)
  .eq('estado', 'Jugado')
  .not('sets_local', 'is', null)
  .not('sets_visitante', 'is', null);
const partidos = partidosData ?? [];
if (!partidos.length) return [];
```

Note: `marcadores` is intentionally excluded from the select. It is JSONB (~100–500 bytes/row) and its only use was populating `puntos_favor`/`puntos_contra` which are not used for sorting. Including it for a 20-jornada view would fetch ~100 rows of unnecessary JSON. If puntos stats are ever needed in the display, add them back at that time.

**C. Accumulate per-team stats:**

Use a `Map<string, TeamAcc>` (internal interface). For each partido:

```ts
const sL = p.sets_local, sV = p.sets_visitante;
const totalSets = sL + sV;   // 3 = sweep/3-0, 4 = 3-1, 5 = 3-2
const homeWon = sL > sV;

// sets
home.sets_favor += sL; home.sets_contra += sV;
away.sets_favor += sV; away.sets_contra += sL;

// matches played — both teams played this match
home.jugados++; away.jugados++;

// wins/losses/competition points
if (homeWon) {
  home.ganados++; away.perdidos++;
  if (isFlat2) {
    home.puntos += 2; away.puntos += 1;
  } else if (totalSets < 5) { home.ganados3++; home.puntos += 3; away.perdidos0++; }
  else                       { home.ganados2++; home.puntos += 2; away.perdidos1++; away.puntos += 1; }
} else {
  away.ganados++; home.perdidos++;
  if (isFlat2) {
    away.puntos += 2; home.puntos += 1;
  } else if (totalSets < 5) { away.ganados3++; away.puntos += 3; home.perdidos0++; }
  else                       { away.ganados2++; away.puntos += 2; home.perdidos1++; home.puntos += 1; }
}
```

**D. Sort:** `puntos DESC` → `ganados DESC` → sets ratio DESC (guard against division by zero with `|| 0`).

**E. Assign positions and enrich:**

After sorting, assign `posicion` before enrichment:
```ts
const accArray = [...acc.values()];
// sort here ...
accArray.forEach((r, i) => { r.posicion = i + 1; });
```

Enrich by calling `fetchEquiposWithClubs(supabase, equipoIds)` **once** (see section 4 for why this call is hoisted to the page). Map each `TeamAcc` to `EnrichedClasificacionRow`:

```ts
return accArray.map(a => ({
  id: `${grupoId}-${a.equipoId}-${upToJornadaNumero}`,  // stable composite key, not a DB UUID
  grupo_id: grupoId,
  equipo_id: a.equipoId,
  computed_at: new Date().toISOString(),
  posicion: a.posicion,
  puntos: a.puntos,
  jugados: a.jugados,
  ganados: a.ganados,
  ganados2: a.ganados2,
  ganados3: a.ganados3,
  perdidos: a.perdidos,
  perdidos0: a.perdidos0,
  perdidos1: a.perdidos1,
  sets_favor: a.sets_favor,
  sets_contra: a.sets_contra,
  puntos_favor: 0,   // not computed — marcadores excluded
  puntos_contra: 0,
  equipo_nombre: equipos.get(a.equipoId)?.nombre_comercial ?? '',
  logo: (() => { const c = clubs.get(equipos.get(a.equipoId)?.club_id ?? ''); return c?.logo_url ?? c?.logo_url_externo ?? null; })(),
  color_local: equipos.get(a.equipoId)?.color_local ?? null,
}));
```

Key points:
- `id` uses a composite string (not `equipoId` directly) so it is unique across groups and jornadas and satisfies the `string` type without being a DB UUID.
- `grupo_id` and `computed_at` are explicitly populated — both are required fields on `Clasificacion`.
- `jugados` is incremented in step C above — not left at 0.
- `posicion` is assigned in the sort step above — not left at the DB default of 0.

---

## 4. `page.tsx` — shared enrichment, conditional standings fetch

### Step 1 — extend `GrupoMeta` and `getGrupoMeta`

Add `categoria: string` to the `GrupoMeta` interface. In the Supabase select string inside `getGrupoMeta`, extend the `competiciones` fragment:

```ts
// before
'nombre, fase:fases(nombre, competicion:competiciones(nombre, federacion:federaciones(nombre)))'
// after
'nombre, fase:fases(nombre, competicion:competiciones(nombre, categoria:categorias(nombre), federacion:federaciones(nombre)))'
```

Extract `categoria.nombre` from the result and populate `grupoMeta.categoria`.

### Step 2 — keep `grupoMeta` + `jornadas` in one `Promise.all` (unchanged).

### Step 3 — resolve `activeJornadaId` (same logic as today).

### Step 4 — derive `isLatestJornada`, `isFlat2`, and `prevJornada`

```ts
const latestJornada = jornadas[jornadas.length - 1];
const isLatestJornada = !activeJornada || activeJornadaId === latestJornada?.id;

const isFlat2 = !STANDARD_CATEGORIES.has(grupoMeta.categoria);

// Use filter + at(-1) instead of numero - 1 to handle non-contiguous jornada numbers
// (e.g. if jornada 3 was cancelled, jornadas may be [1, 2, 4, 5, ...])
const prevJornada = activeJornada
  ? (jornadas.filter(j => j.numero < activeJornada.numero).at(-1) ?? null)
  : null;
```

The `filter(...).at(-1)` approach is safe even if jornada numbers are non-contiguous. The guard `activeJornada ?` means we never attempt `.numero` on undefined — no non-null assertions needed.

### Step 5 — fetch standings (current + prev) and partidos in parallel

```ts
const [clasificacion, prevClasificacion, partidos] = await Promise.all([
  isLatestJornada
    ? getClasificacion(supabase, grupoId).catch(() => [])
    : getClasificacionAtJornada(supabase, grupoId, activeJornada!.numero, isFlat2).catch(() => []),
  prevJornada
    ? getClasificacionAtJornada(supabase, grupoId, prevJornada.numero, isFlat2).catch(() => [])
    : Promise.resolve([] as EnrichedClasificacionRow[]),
  activeJornadaId
    ? getPartidosByJornada(supabase, activeJornadaId).catch(() => [])
    : Promise.resolve([] as EnrichedPartido[]),
]);
```

`isFlat2` is passed consistently to **all** `getClasificacionAtJornada` calls. There is only one canonical `Promise.all` block (the earlier draft duplicated it in section 5 — that duplicate is removed here).

### Step 6 — `unstable_cache` wrapper (performance)

Wrap `getClasificacionAtJornada` calls with `unstable_cache` to avoid redundant full recomputes on rapid page refreshes. The page is already dynamic (cookies + searchParams), so ISR does not help, but `unstable_cache` provides a 60-second server-side cache per `(grupoId, jornadaNumero)`:

```ts
import { unstable_cache } from 'next/cache';

const cachedClasificacionAtJornada = (grupoId: string, numero: number, isFlat2: boolean) =>
  unstable_cache(
    () => getClasificacionAtJornada(supabase, grupoId, numero, isFlat2),
    [`standings-${grupoId}-${numero}`],
    { revalidate: 60 },
  )();
```

Use `cachedClasificacionAtJornada` in the `Promise.all` above instead of direct calls.

---

## 5. `page.tsx` — standings label and empty state

Replace the current `<h2>Clasificación</h2>` with:

```tsx
<div className="flex items-baseline gap-3 mb-3">
  <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
    Clasificación
  </h2>
  {!isLatestJornada && activeJornada && (
    <span className="text-xs text-muted-foreground">
      tras jornada {activeJornada.numero}
    </span>
  )}
</div>
```

For the empty standings case (jornada with no played matches yet), replace the current empty/missing fallback with an explicit message:

```tsx
{clasificacion.length > 0
  ? <StandingsTable rows={clasificacion} prevPositionMap={prevPositionMap} />
  : <p className="text-sm text-muted-foreground">
      Aún no hay resultados para esta jornada.
    </p>
}
```

---

## 6. Position change indicators

### Build a position map

```ts
const prevPositionMap = new Map<string, number>(
  prevClasificacion.map(r => [r.equipo_id, r.posicion])
);
```

Pass `prevPositionMap` into `StandingsTable`.

### `StandingsTable` changes

Add `prevPositionMap?: Map<string, number>` prop.

In the position cell (`<td>` for `#`):

```tsx
<td className="px-3 py-2 text-right text-muted-foreground">
  <span>{row.posicion}</span>
  {prevPositionMap && (() => {
    const prev = prevPositionMap.get(row.equipo_id);
    if (prev === undefined) return null;            // new entrant — no indicator
    if (prev === row.posicion) return (
      <span className="ml-1 text-xs text-muted-foreground">—</span>
    );
    if (prev > row.posicion) return (
      <span className="ml-1 text-xs text-green-500">▲</span>
    );
    return (
      <span className="ml-1 text-xs text-red-500">▼</span>
    );
  })()}
</td>
```

`prev > row.posicion` means the team moved *up* the table (e.g. was 3rd, now 2nd).

---

## 7. Unit tests (required before merging)

Create `src/services/canonical/__tests__/getClasificacionAtJornada.test.ts`.

The existing test suite has no coverage for standings computation logic — `npm test` passing does not validate this feature. Tests must cover:

- **Empty jornada** — 0 partidos for the grupo → returns `[]`
- **Single jornada, standard points** — verify `puntos`, `ganados`, `ganados3`, `ganados2`, `perdidos`, `perdidos0`, `perdidos1`, `jugados`, `sets_favor`, `sets_contra` for a known result set
- **Flat-2 points** (`isFlat2 = true`) — any win → 2 pts, any loss → 1 pt regardless of sets
- **Sort correctness** — ties in puntos broken by ganados, then sets ratio
- **`posicion` assignment** — first row has `posicion = 1`, last row has `posicion = N`
- **`jugados` correctness** — a team with 3 played matches has `jugados = 3`
- **Non-contiguous jornada** — if jornadas are [1, 2, 4], querying `upToJornadaNumero = 4` returns correct accumulation
- **Suspended/postponed matches excluded** — partidos with `estado = 'Aplazado'` or `'Suspendido'` are not counted
- **Position delta** — `prevPositionMap` built from jornada N-1 correctly identifies ▲/▼ vs jornada N

---

## Verification

1. Open `/ligas/[grupoId]` for a **Senior or Junior** competition (standard points).
   - Default view: standings from `clasificaciones`, position indicators shown vs jornada N-1, no label.
   - Click jornada 2+: standings recompute, label "tras jornada X" appears, indicators reflect change from previous jornada.
   - Click jornada 1: standings recompute, no indicators (no previous jornada).
   - Click the latest jornada: switches back to `getClasificacion`, label disappears.
2. Open `/ligas/[grupoId]` for a **Cadete or lower** competition (flat-2 points).
   - Verify computed `puntos` match the expected 2/1 pattern — teams should not show 3-point wins.
3. Select a **future jornada** (all matches `Programado`): standings show "Aún no hay resultados para esta jornada." instead of a blank table.
4. Run `npm test` from `vb-hub/` — all unit tests for `getClasificacionAtJornada` pass.
5. Confirm DB call count with Supabase query logs: non-latest jornada view should show ≤12 calls (not 14).
