import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncSeason } from './season';

// ── Mock the FMV fetcher ──────────────────────────────────────────────────────
vi.mock('../fetcher', () => ({
  fetchTiposCompeticion: vi.fn(),
  fetchCompeticiones: vi.fn(),
  fetchDivisiones: vi.fn(),
  fetchFases: vi.fn(),
  fetchGrupos: vi.fn(),
  fetchDatosGrupo: vi.fn(),
  fetchJornadas: vi.fn(),
  fetchPartidosByJornada: vi.fn(),
  fetchClasificacion: vi.fn(),
}));

import {
  fetchTiposCompeticion, fetchCompeticiones, fetchDivisiones,
  fetchFases, fetchGrupos, fetchDatosGrupo, fetchJornadas,
  fetchPartidosByJornada, fetchClasificacion,
} from '../fetcher';

// ── Minimal fixture factories ─────────────────────────────────────────────────

const tipo = { id: '1', nombre: 'Federadas', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' };
const comp = { id: 'comp-1', nombre_comp: 'Liga Madrileña', categoria_sexo: '', categoria: 'Senior', sexo: 'M' };
const division = { id: 'div-1', nombre: 'División de Honor' };
const fase = { id: 'fase-1', nombre: 'Liga' };
const grupo = { id: 'grupo-1', nombre: 'Único' };
const datosGrupo = { id: 1, nombre: 'Único', fase: 'Liga', division: 'División de Honor', competicion: 'Liga Madrileña', tipoCompeticion: 'Federadas', rutaCompleta: 'a/b/c' };
const jornada = { id: 101, numero: '1', fecha: '2026-10-01' };
const partido = {
  id: 201, fecha: '2026-10-01', hora: '18:00', fecha_hora: '', dia_hora: '',
  pabellon: 'Pabellón', pista: null, img_local: '', img_visitante: '',
  equipo_local: 'CV Madrid', equipo_visitante: 'CV Barcelona',
  puntos_local: '3', puntos_visitante: '0',
  sets_local: '3', sets_visitante: '0',
  puntos_local_juego_1: '25', puntos_visitante_juego_1: '20',
  puntos_local_juego_2: '25', puntos_visitante_juego_2: '18',
  puntos_local_juego_3: '25', puntos_visitante_juego_3: '22',
  puntos_local_juego_4: '0', puntos_visitante_juego_4: '0',
  puntos_local_juego_5: '0', puntos_visitante_juego_5: '0',
  clubLocalId: 'club-1', clubVisitanteId: 'club-2',
  finalizado: true, esAplazado: false, ubicacion: null,
};
const standing = {
  id: 1, equipoId: 'eq-1', nombre: 'CV Madrid', posicion: '1',
  puntos: '3', jugados: '1', ganados: '1', ganados3: '1', ganados2: '0',
  perdidos: '0', perdidos1: '0', perdidos0: '0', empatados: '0',
  no_presentados: '0', sets_a_favor: '3', sets_en_contra: '0',
  puntos_a_favor: '75', puntos_en_contra: '60', sanciones: '0',
  club_Id: 'club-1', imagen: '',
};

// ── Supabase mock builder ─────────────────────────────────────────────────────
// Each table returns a chainable object that handles both .select() (season
// detection) and .upsert().select() (writes).

function makeSupabase({ storedGroups = [] as Array<{ fmv_id: string }> } = {}) {
  const from = vi.fn((table: string) => {
    const upsertChain = {
      select: vi.fn().mockResolvedValue({ error: null, count: 1 }),
    };
    // For fmv_groups: support both .select('fmv_id') (detection read) and
    // .upsert(...).select(...) (write). Distinguish by checking if called with
    // a plain string arg (read path) vs being chained after upsert.
    if (table === 'fmv_groups') {
      return {
        select: (col?: string) => {
          // Detection read — returns stored group IDs
          if (col === 'fmv_id') return Promise.resolve({ data: storedGroups, error: null });
          return Promise.resolve({ data: storedGroups, error: null });
        },
        upsert: () => upsertChain,
      };
    }
    return { upsert: () => upsertChain };
  });

  return { from };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('syncSeason', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchTiposCompeticion).mockResolvedValue([tipo]);
    vi.mocked(fetchCompeticiones).mockResolvedValue([comp]);
    vi.mocked(fetchDivisiones).mockResolvedValue([division]);
    vi.mocked(fetchFases).mockResolvedValue([fase]);
    vi.mocked(fetchGrupos).mockResolvedValue([grupo]);
    vi.mocked(fetchDatosGrupo).mockResolvedValue(datosGrupo);
    vi.mocked(fetchJornadas).mockResolvedValue([jornada]);
    vi.mocked(fetchPartidosByJornada).mockResolvedValue([partido]);
    vi.mocked(fetchClasificacion).mockResolvedValue([standing]);
  });

  it('returns no errors and counts on a clean first run', async () => {
    const { from } = makeSupabase({ storedGroups: [] });
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.errors).toHaveLength(0);
    expect(result.newSeasonDetected).toBeFalsy();
  });

  it('calls fetchTiposCompeticion and fetches competitions for every federadas tipo', async () => {
    const { from } = makeSupabase();
    await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(fetchTiposCompeticion).toHaveBeenCalledOnce();
    expect(fetchCompeticiones).toHaveBeenCalledWith('1');
  });

  it('fetches competitions for all es_federada tipos when there are multiple', async () => {
    const tipo2 = { id: '5', nombre: 'Torneos Federados', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' };
    vi.mocked(fetchTiposCompeticion).mockResolvedValue([tipo, tipo2]);
    vi.mocked(fetchCompeticiones).mockImplementation(tipoId =>
      Promise.resolve([{ ...comp, id: `comp-${tipoId}` }])
    );
    const { from } = makeSupabase();
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(fetchCompeticiones).toHaveBeenCalledWith('1');
    expect(fetchCompeticiones).toHaveBeenCalledWith('5');
    expect(result.errors).toHaveLength(0);
  });

  it('detects a new season when stored group IDs differ from fetched IDs', async () => {
    const { from } = makeSupabase({ storedGroups: [{ fmv_id: 'old-group' }] });
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.newSeasonDetected).toBe(true);
  });

  it('proceeds past season check when force=true even if group IDs differ', async () => {
    const { from } = makeSupabase({ storedGroups: [{ fmv_id: 'old-group' }] });
    const result = await syncSeason(
      { from } as unknown as Parameters<typeof syncSeason>[0],
      { force: true },
    );
    expect(result.newSeasonDetected).toBeUndefined();
    expect(result.errors).toHaveLength(0);
  });

  it('does not flag new season on first run (no stored groups)', async () => {
    const { from } = makeSupabase({ storedGroups: [] });
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.newSeasonDetected).toBeFalsy();
  });

  it('does not flag new season when stored groups match fetched groups', async () => {
    const { from } = makeSupabase({ storedGroups: [{ fmv_id: 'grupo-1' }] });
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.newSeasonDetected).toBeFalsy();
  });

  it('returns an error if no federadas type is found', async () => {
    vi.mocked(fetchTiposCompeticion).mockResolvedValue([
      { ...tipo, es_federada: '0' },
    ]);
    const { from } = makeSupabase();
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/no federadas/i);
  });

  it('records errors per group when FMV fetch throws, does not abort others', async () => {
    vi.mocked(fetchJornadas).mockRejectedValue(new Error('network timeout'));
    const { from } = makeSupabase();
    const result = await syncSeason({ from } as unknown as Parameters<typeof syncSeason>[0]);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some(e => e.includes('network timeout'))).toBe(true);
  });
});
