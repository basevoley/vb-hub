import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncCalendar } from './calendar';

vi.mock('../fetcher', () => ({
  fetchJornadas: vi.fn(),
  fetchPartidosByJornada: vi.fn(),
}));

import { fetchJornadas, fetchPartidosByJornada } from '../fetcher';

const TODAY = new Date().toISOString().slice(0, 10);
const FUTURE = '2099-12-31';

const upcomingJornada = { id: 101, numero: '5', fecha: FUTURE };
const unfinishedFixture = {
  id: 201, fecha: FUTURE, hora: '18:00', fecha_hora: '', dia_hora: '',
  pabellon: 'Pabellón', pista: null, img_local: '', img_visitante: '',
  equipo_local: 'CV Madrid', equipo_visitante: 'CV Barcelona',
  puntos_local: '0', puntos_visitante: '0',
  sets_local: '0', sets_visitante: '0',
  puntos_local_juego_1: '0', puntos_visitante_juego_1: '0',
  puntos_local_juego_2: '0', puntos_visitante_juego_2: '0',
  puntos_local_juego_3: '0', puntos_visitante_juego_3: '0',
  puntos_local_juego_4: '0', puntos_visitante_juego_4: '0',
  puntos_local_juego_5: '0', puntos_visitante_juego_5: '0',
  clubLocalId: 'club-1', clubVisitanteId: 'club-2',
  finalizado: false, esAplazado: false, ubicacion: null,
};

function makeSupabase(storedJornadas: Array<{ fmv_id: string; group_id: string }> = []) {
  const upsertChain = { select: vi.fn().mockResolvedValue({ error: null, count: 1 }) };
  const from = vi.fn((table: string) => {
    if (table === 'fmv_jornadas') {
      return {
        select: () => ({ gte: () => Promise.resolve({ data: storedJornadas, error: null }) }),
        upsert: () => upsertChain,
      };
    }
    return { upsert: () => upsertChain };
  });
  return { from };
}

describe('syncCalendar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchJornadas).mockResolvedValue([upcomingJornada]);
    vi.mocked(fetchPartidosByJornada).mockResolvedValue([unfinishedFixture]);
  });

  it('returns empty result when no upcoming jornadas in DB', async () => {
    const { from } = makeSupabase([]);
    const result = await syncCalendar({ from } as unknown as Parameters<typeof syncCalendar>[0]);
    expect(result.errors).toHaveLength(0);
    expect(fetchJornadas).not.toHaveBeenCalled();
  });

  it('fetches jornadas for each distinct group_id', async () => {
    const { from } = makeSupabase([
      { fmv_id: 'j-1', group_id: 'g-1' },
      { fmv_id: 'j-2', group_id: 'g-1' },
      { fmv_id: 'j-3', group_id: 'g-2' },
    ]);
    await syncCalendar({ from } as unknown as Parameters<typeof syncCalendar>[0]);
    expect(fetchJornadas).toHaveBeenCalledTimes(2);
    expect(fetchJornadas).toHaveBeenCalledWith('g-1');
    expect(fetchJornadas).toHaveBeenCalledWith('g-2');
  });

  it('does not fetch fixtures for past jornadas', async () => {
    vi.mocked(fetchJornadas).mockResolvedValue([
      { id: 99, numero: '1', fecha: '2020-01-01' },
    ]);
    const { from } = makeSupabase([{ fmv_id: 'j-1', group_id: 'g-1' }]);
    await syncCalendar({ from } as unknown as Parameters<typeof syncCalendar>[0]);
    expect(fetchPartidosByJornada).not.toHaveBeenCalled();
  });

  it('records errors per group without aborting others', async () => {
    vi.mocked(fetchJornadas).mockRejectedValue(new Error('timeout'));
    const { from } = makeSupabase([{ fmv_id: 'j-1', group_id: 'g-1' }]);
    const result = await syncCalendar({ from } as unknown as Parameters<typeof syncCalendar>[0]);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toContain('timeout');
  });
});
