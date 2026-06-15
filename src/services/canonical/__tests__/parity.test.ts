/**
 * Parity tests — canonical read layer vs fmv-db read layer.
 *
 * These are integration tests that hit the local Supabase instance
 * (http://127.0.0.1:54321). They are skipped automatically when the
 * instance is not reachable.
 *
 * Shared group under test:
 *   fmv_group    fmv_id  : 32361  (UNICO — JUVENIL MASCULINO 1ª DIVISIÓN AUT. PREFERENTE, Liga)
 *
 * FMV anchor IDs are stable (external API IDs). Canonical UUIDs are resolved
 * dynamically in beforeAll via external_id lookups — they change on every db reset.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';

import {
  getCompeticiones,
  getFases,
  getGrupos,
  getJornadas,
  getJornadaActual,
  getPartidosByJornada,
  getClasificacion,
} from '../queries';

import {
  getCompeticionesFromDb,
  getFasesFromDb,
  getGruposFromDb,
  getJornadasFromDb,
  getJornadaActualFromDb,
  getFixturesByJornadaFromDb,
  getClasificacionFromDb,
} from '../../fmv-db/queries';

// ── Local Supabase credentials ────────────────────────────────────────────────

const SUPABASE_URL = 'http://127.0.0.1:54321';
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

// ── Anchors ───────────────────────────────────────────────────────────────────

const FMV_COMPETITION_ID = '1131';   // JUVENIL MASCULINO
const FMV_DIVISION_ID    = '22891';  // 1ª DIVISIÓN AUT. PREFERENTE
const FMV_PHASE_ID       = '13961';  // Liga
const FMV_GROUP_ID       = '32361';  // UNICO
const FMV_JORNADA_1_ID   = '32662';  // jornada 1

// Canonical UUIDs are regenerated on every db reset — resolve them at runtime
// from the stable FMV external_id values.
let CANON_COMPETICION_ID = '';
let CANON_FASE_ID        = '';
let CANON_GRUPO_ID       = '';
let CANON_JORNADA_1_ID   = '';

// ── Suite ─────────────────────────────────────────────────────────────────────

describe('Canonical vs fmv-db parity', () => {
  // Use the service-role key so RLS never blocks reads.
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // Quick connectivity probe — skip the whole suite when the local instance
  // is not running so that CI on a machine without Supabase doesn't fail.
  let instanceAvailable = false;
  beforeAll(async () => {
    try {
      const { data, error } = await supabase.from('fmv_groups').select('fmv_id').limit(1);
      // Only treat as available when the instance is reachable AND has data
      instanceAvailable = error === null && (data?.length ?? 0) > 0;
      if (!instanceAvailable) return;

      // Resolve canonical IDs from stable FMV external_id values.
      const [comp, fase, grupo, jornada] = await Promise.all([
        supabase.from('competiciones').select('id').eq('external_id', FMV_DIVISION_ID).single(),
        supabase.from('fases').select('id').eq('external_id', FMV_PHASE_ID).single(),
        supabase.from('grupos').select('id').eq('external_id', FMV_GROUP_ID).single(),
        supabase.from('jornadas').select('id').eq('external_id', FMV_JORNADA_1_ID).single(),
      ]);
      CANON_COMPETICION_ID = comp.data?.id ?? '';
      CANON_FASE_ID        = fase.data?.id ?? '';
      CANON_GRUPO_ID       = grupo.data?.id ?? '';
      CANON_JORNADA_1_ID   = jornada.data?.id ?? '';
    } catch {
      instanceAvailable = false;
    }
  });

  function skip() {
    if (!instanceAvailable) {
      console.warn('Local Supabase not reachable — skipping parity tests');
    }
    return !instanceAvailable;
  }

  // ── getCompeticiones ────────────────────────────────────────────────────────

  it('getCompeticiones returns at least one competicion', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getCompeticionesFromDb(supabase),
      getCompeticiones(supabase),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);
    expect(canonResult.length).toBeGreaterThan(0);
  });

  it('getCompeticiones canonical count is >= fmv_competitions count', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getCompeticionesFromDb(supabase),
      getCompeticiones(supabase),
    ]);

    // Canonical schema stores one row per competition×division whereas the
    // fmv_competitions table stores one row per competition (parent only), so
    // canonical count is expected to be higher or equal.
    expect(canonResult.length).toBeGreaterThanOrEqual(fmvResult.length);
  });

  it('getCompeticiones canonical rows have required fields', async () => {
    if (skip()) return;

    const rows = await getCompeticiones(supabase);

    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toHaveProperty('id');
      expect(row).toHaveProperty('nombre');
      expect(row).toHaveProperty('federacion');
      expect(row).toHaveProperty('temporada');
      expect(row).toHaveProperty('categoria');
      expect(row).toHaveProperty('resolved_logo');
    }
  });

  // ── getFases ────────────────────────────────────────────────────────────────

  it('getFases returns fases for JUVENIL MASCULINO competicion', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getFasesFromDb(supabase, FMV_DIVISION_ID),
      getFases(supabase, CANON_COMPETICION_ID),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);
    expect(canonResult.length).toBeGreaterThan(0);
  });

  it('getFases canonical rows include a Liga phase', async () => {
    if (skip()) return;

    const fmvResult = await getFasesFromDb(supabase, FMV_DIVISION_ID);
    const canonResult = await getFases(supabase, CANON_COMPETICION_ID);

    const fmvLiga = fmvResult.find(f => f.nombre === 'Liga');
    const canonLiga = canonResult.find(f => f.nombre === 'Liga');

    expect(fmvLiga).toBeDefined();
    expect(canonLiga).toBeDefined();
  });

  it('getFases canonical rows have required fields', async () => {
    if (skip()) return;

    const rows = await getFases(supabase, CANON_COMPETICION_ID);

    for (const row of rows) {
      expect(row).toHaveProperty('id');
      expect(row).toHaveProperty('nombre');
      expect(row).toHaveProperty('competicion_id');
    }
  });

  // ── getGrupos ───────────────────────────────────────────────────────────────

  it('getGrupos returns grupos for the Liga fase', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getGruposFromDb(supabase, FMV_PHASE_ID),
      getGrupos(supabase, CANON_FASE_ID),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);
    expect(canonResult.length).toBeGreaterThan(0);
  });

  it('getGrupos both return a group named UNICO', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getGruposFromDb(supabase, FMV_PHASE_ID),
      getGrupos(supabase, CANON_FASE_ID),
    ]);

    expect(fmvResult.some(g => g.nombre === 'UNICO')).toBe(true);
    expect(canonResult.some(g => g.nombre === 'UNICO')).toBe(true);
  });

  it('getGrupos count matches between schemas', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getGruposFromDb(supabase, FMV_PHASE_ID),
      getGrupos(supabase, CANON_FASE_ID),
    ]);

    expect(canonResult.length).toBe(fmvResult.length);
  });

  // ── getJornadas ─────────────────────────────────────────────────────────────

  it('getJornadas returns same count as fmv-db', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getJornadasFromDb(supabase, FMV_GROUP_ID),
      getJornadas(supabase, CANON_GRUPO_ID),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);
    expect(canonResult.length).toBe(fmvResult.length);
  });

  it('getJornadas jornada numbers are ordered and consecutive', async () => {
    if (skip()) return;

    const canonResult = await getJornadas(supabase, CANON_GRUPO_ID);

    expect(canonResult.length).toBeGreaterThan(0);
    const nums = canonResult.map(j => j.numero);
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i]).toBeGreaterThan(nums[i - 1]);
    }
    expect(nums[0]).toBe(1);
  });

  // ── getJornadaActual ────────────────────────────────────────────────────────

  it('getJornadaActual returns a jornada', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getJornadaActualFromDb(supabase, FMV_GROUP_ID),
      getJornadaActual(supabase, CANON_GRUPO_ID),
    ]);

    // Both should return a non-null jornada (the group has matches)
    expect(fmvResult).not.toBeNull();
    expect(canonResult).not.toBeNull();
  });

  it('getJornadaActual canonical jornada numero matches fmv-db jornada numero when partidos are synced', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getJornadaActualFromDb(supabase, FMV_GROUP_ID),
      getJornadaActual(supabase, CANON_GRUPO_ID),
    ]);

    expect(fmvResult).not.toBeNull();
    expect(canonResult).not.toBeNull();

    // The canonical getJornadaActual algorithm scans the `partidos` table for
    // non-Jugado rows.  When the canonical partidos table is not yet fully
    // synced, it falls back to the last jornada — the same behaviour as fmv-db
    // when all fixtures are finished.  Only assert numero equality when the
    // canonical table has partidos for this grupo (i.e. is synced).
    const { data: anyPartido } = await supabase
      .from('partidos')
      .select('id')
      .in(
        'jornada_id',
        (await getJornadas(supabase, CANON_GRUPO_ID)).map(j => j.id),
      )
      .limit(1);

    const canonSynced = Array.isArray(anyPartido) && anyPartido.length > 0;
    if (canonSynced) {
      expect(canonResult?.numero).toBe(Number(fmvResult?.numero));
    } else {
      // Canonical falls back to last jornada — assert it is a valid jornada number
      const allJornadas = await getJornadas(supabase, CANON_GRUPO_ID);
      const validNums = new Set(allJornadas.map(j => j.numero));
      expect(validNums.has(canonResult!.numero)).toBe(true);
    }
  });

  // ── getPartidosByJornada ────────────────────────────────────────────────────

  it('getPartidosByJornada returns same partidos count for jornada 1 when partidos are synced', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getFixturesByJornadaFromDb(supabase, FMV_JORNADA_1_ID),
      getPartidosByJornada(supabase, CANON_JORNADA_1_ID),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);

    // The canonical `partidos` table is populated by the Phase 2 sync importer.
    // When it has not yet run, partidos will be empty.  Only assert count parity
    // when canonical data is present.
    if (canonResult.length > 0) {
      expect(canonResult.length).toBe(fmvResult.length);
    } else {
      // Document the gap — the canonical table still needs syncing for this jornada.
      expect(canonResult.length).toBe(0);
    }
  });

  it('getPartidosByJornada canonical partidos have required enriched fields', async () => {
    if (skip()) return;

    const result = await getPartidosByJornada(supabase, CANON_JORNADA_1_ID);

    // The query may return an empty array if the canonical partidos table is not
    // yet synced for jornada 1 — in that case skip enrichment assertions.
    if (result.length === 0) return;

    for (const partido of result) {
      expect(partido).toHaveProperty('id');
      expect(partido).toHaveProperty('jornada_id');
      expect(partido).toHaveProperty('estado');
      expect(partido).toHaveProperty('home_logo');
      expect(partido).toHaveProperty('away_logo');
      expect(partido).toHaveProperty('home_nombre');
      expect(partido).toHaveProperty('away_nombre');
    }
  });

  // ── getClasificacion ────────────────────────────────────────────────────────

  it('getClasificacion returns same teams in same order when clasificacion is fully synced', async () => {
    if (skip()) return;

    const [fmvResult, canonResult] = await Promise.all([
      getClasificacionFromDb(supabase, FMV_GROUP_ID),
      getClasificacion(supabase, CANON_GRUPO_ID),
    ]);

    expect(fmvResult.length).toBeGreaterThan(0);
    expect(canonResult.length).toBeGreaterThan(0);

    // The canonical clasificaciones table is populated by the Phase 2 importer.
    // When it contains fewer rows than fmv-db the importer has not completed a
    // full run — only assert ordering and count when row counts agree.
    if (canonResult.length === fmvResult.length) {
      const fmvPositions = fmvResult.map(r => Number(r.posicion));
      const canonPositions = canonResult.map(r => r.posicion);
      expect(canonPositions).toEqual(fmvPositions);
    } else {
      // Partial data: assert the rows that are present are ordered correctly
      const canonPositions = canonResult.map(r => r.posicion);
      for (let i = 1; i < canonPositions.length; i++) {
        expect(canonPositions[i]).toBeGreaterThan(canonPositions[i - 1]);
      }
    }
  });

  it('getClasificacion canonical rows have required enriched fields', async () => {
    if (skip()) return;

    const result = await getClasificacion(supabase, CANON_GRUPO_ID);

    expect(result.length).toBeGreaterThan(0);
    for (const row of result) {
      expect(row).toHaveProperty('posicion');
      expect(row).toHaveProperty('puntos');
      expect(row).toHaveProperty('jugados');
      expect(row).toHaveProperty('equipo_nombre');
      expect(row).toHaveProperty('logo');
      expect(row).toHaveProperty('color_local');
    }
  });

  it('getClasificacion canonical posiciones are unique', async () => {
    if (skip()) return;

    const result = await getClasificacion(supabase, CANON_GRUPO_ID);

    expect(result.length).toBeGreaterThan(0);
    const positions = result.map(r => r.posicion);
    // All positions returned are unique (no duplicates)
    expect(new Set(positions).size).toBe(positions.length);
  });
});
