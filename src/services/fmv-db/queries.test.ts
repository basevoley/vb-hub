import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getCompeticionesFromDb, getDivisionesFromDb, getFasesFromDb, getGruposFromDb,
  getDatosGrupoFromDb, getJornadasFromDb, getJornadaActualFromDb,
  getFixturesByJornadaFromDb, getClasificacionFromDb,
} from './queries';

const TODAY = new Date().toISOString().slice(0, 10);
const FUTURE = '2099-12-31';

const competicion = { fmv_id: 'c-1', tipo_id: '1', nombre_comp: 'Liga', categoria: 'Senior', sexo: 'M', synced_at: TODAY };
const division = { fmv_id: 'd-1', competition_id: 'c-1', nombre: 'Primera', synced_at: TODAY };
const fase = { fmv_id: 'f-1', season_division_id: 'd-1', nombre: 'Regular', synced_at: TODAY };
const group = { fmv_id: 'g-1', phase_id: 'f-1', nombre: 'Único', competicion: 'Liga', division: 'Primera', fase: 'Regular', ruta_completa: 'Liga/Primera/Regular/Único', synced_at: TODAY };
const jornada1 = { fmv_id: 'j-1', group_id: 'g-1', numero: '1', fecha: TODAY, synced_at: TODAY };
const jornada2 = { fmv_id: 'j-2', group_id: 'g-1', numero: '2', fecha: FUTURE, synced_at: TODAY };
const baseFixture = {
  fmv_id: 'fx-1', jornada_id: 'j-1', group_id: 'g-1',
  fecha: TODAY, hora: '18:00', pabellon: 'Pab', pista: null,
  club_local_id: 'club-1', club_visitante_id: 'club-2',
  equipo_local: 'CV Madrid', equipo_visitante: 'CV Barcelona',
  img_local: 'http://fmv/madrid.png', img_visitante: 'http://fmv/barça.png',
  sets_local: '3', sets_visitante: '0',
  puntos_local: '3', puntos_visitante: '0',
  set_scores: [{ set: 1, local: 25, visitante: 20 }],
  finalizado: true, es_aplazado: false, synced_at: TODAY,
};
const standing = {
  group_id: 'g-1', club_id: 'club-1', equipo_id: 'eq-1', nombre: 'CV Madrid',
  posicion: '1', imagen: 'http://fmv/madrid.png',
  puntos: '3', jugados: '1', ganados: '1', ganados3: '1', ganados2: '0',
  perdidos: '0', perdidos1: '0', perdidos0: '0',
  sets_a_favor: '3', sets_en_contra: '0', puntos_a_favor: '75', puntos_en_contra: '60',
  synced_at: TODAY,
};
const profile = { fmv_club_id: 'club-1', logo_url: 'http://cdn/madrid.png', home_shirt_color: '#FF0000', away_shirt_color: '#FFFFFF', updated_at: TODAY };

function makeSelect(rows: unknown[]) {
  const chain = {
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: rows[0] ?? null, error: null }),
    then: undefined as unknown,
  };
  const promise = Promise.resolve({ data: rows, error: null });
  Object.assign(chain, {
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  });
  return chain;
}

function makeSupabase(tableData: Record<string, unknown[]>) {
  return {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => makeSelect(tableData[table] ?? [])),
    })),
  };
}

describe('getCompeticionesFromDb', () => {
  it('returns competitions for tipo_id', async () => {
    const sb = makeSupabase({ fmv_competitions: [competicion] });
    const result = await getCompeticionesFromDb(sb as never, '1');
    expect(result).toHaveLength(1);
    expect(result[0].nombre_comp).toBe('Liga');
  });

  it('returns empty array when table is empty', async () => {
    const sb = makeSupabase({ fmv_competitions: [] });
    const result = await getCompeticionesFromDb(sb as never);
    expect(result).toEqual([]);
  });
});

describe('getDivisionesFromDb', () => {
  it('returns divisions for competition', async () => {
    const sb = makeSupabase({ fmv_season_divisions: [division] });
    const result = await getDivisionesFromDb(sb as never, 'c-1');
    expect(result[0].fmv_id).toBe('d-1');
  });
});

describe('getFasesFromDb', () => {
  it('returns phases for division', async () => {
    const sb = makeSupabase({ fmv_phases: [fase] });
    const result = await getFasesFromDb(sb as never, 'd-1');
    expect(result[0].fmv_id).toBe('f-1');
  });
});

describe('getGruposFromDb', () => {
  it('returns groups for phase', async () => {
    const sb = makeSupabase({ fmv_groups: [group] });
    const result = await getGruposFromDb(sb as never, 'f-1');
    expect(result[0].fmv_id).toBe('g-1');
  });
});

describe('getDatosGrupoFromDb', () => {
  it('returns single group', async () => {
    const sb = makeSupabase({ fmv_groups: [group] });
    const result = await getDatosGrupoFromDb(sb as never, 'g-1');
    expect(result?.competicion).toBe('Liga');
  });

  it('returns null when not found', async () => {
    const sb = makeSupabase({ fmv_groups: [] });
    const result = await getDatosGrupoFromDb(sb as never, 'g-999');
    expect(result).toBeNull();
  });
});

describe('getJornadasFromDb', () => {
  it('returns jornadas ordered by fecha', async () => {
    const sb = makeSupabase({ fmv_jornadas: [jornada1, jornada2] });
    const result = await getJornadasFromDb(sb as never, 'g-1');
    expect(result).toHaveLength(2);
  });
});

describe('getJornadaActualFromDb', () => {
  it('returns jornada that has unfinished fixtures', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_jornadas') {
          return { select: () => makeSelect([jornada1, jornada2]) };
        }
        // fmv_fixtures — unfinished in jornada1
        return { select: () => makeSelect([{ jornada_id: 'j-1' }]) };
      }),
    };
    const result = await getJornadaActualFromDb(sb as never, 'g-1');
    expect(result?.fmv_id).toBe('j-1');
  });

  it('returns last jornada when all fixtures are finished', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_jornadas') {
          return { select: () => makeSelect([jornada1, jornada2]) };
        }
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getJornadaActualFromDb(sb as never, 'g-1');
    expect(result?.fmv_id).toBe('j-2');
  });

  it('returns null when no jornadas exist', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_jornadas') return { select: () => makeSelect([]) };
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getJornadaActualFromDb(sb as never, 'g-1');
    expect(result).toBeNull();
  });
});

describe('getFixturesByJornadaFromDb', () => {
  it('enriches fixtures with club_profiles overrides', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_fixtures') return { select: () => makeSelect([baseFixture]) };
        if (table === 'club_profiles') return { select: () => makeSelect([profile]) };
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getFixturesByJornadaFromDb(sb as never, 'j-1');
    expect(result[0].home_logo).toBe('http://cdn/madrid.png');
    expect(result[0].home_shirt_color).toBe('#FF0000');
    expect(result[0].away_shirt_color).toBeNull();
  });

  it('falls back to fmv img when no club profile', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_fixtures') return { select: () => makeSelect([baseFixture]) };
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getFixturesByJornadaFromDb(sb as never, 'j-1');
    expect(result[0].home_logo).toBe('http://fmv/madrid.png');
    expect(result[0].home_shirt_color).toBeNull();
  });

  it('returns empty array when no fixtures', async () => {
    const sb = makeSupabase({ fmv_fixtures: [] });
    const result = await getFixturesByJornadaFromDb(sb as never, 'j-1');
    expect(result).toEqual([]);
  });
});

describe('getClasificacionFromDb', () => {
  it('enriches standings with logo override from club_profiles', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_standings') return { select: () => makeSelect([standing]) };
        if (table === 'club_profiles') return { select: () => makeSelect([profile]) };
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getClasificacionFromDb(sb as never, 'g-1');
    expect(result[0].logo).toBe('http://cdn/madrid.png');
  });

  it('falls back to fmv imagen when no club profile', async () => {
    const sb = {
      from: vi.fn((table: string) => {
        if (table === 'fmv_standings') return { select: () => makeSelect([standing]) };
        return { select: () => makeSelect([]) };
      }),
    };
    const result = await getClasificacionFromDb(sb as never, 'g-1');
    expect(result[0].logo).toBe('http://fmv/madrid.png');
  });

  it('returns empty array when no standings', async () => {
    const sb = makeSupabase({ fmv_standings: [] });
    const result = await getClasificacionFromDb(sb as never, 'g-1');
    expect(result).toEqual([]);
  });
});
