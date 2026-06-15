import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncResults } from './results';

vi.mock('../fetcher', () => ({
  fetchPartidosByJornada: vi.fn(),
  fetchClasificacion: vi.fn(),
}));

import { fetchPartidosByJornada, fetchClasificacion } from '../fetcher';

const TODAY = new Date().toISOString().slice(0, 10);

const pendingFixture = { fmv_id: '201', jornada_id: '101', group_id: 'g-1' };
const finishedPartido = {
  id: 201, fecha: TODAY, hora: '18:00', fecha_hora: '', dia_hora: '',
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

function makeSupabase(pending: typeof pendingFixture[] = [pendingFixture]) {
  const updateChain = { eq: vi.fn().mockResolvedValue({ error: null }) };
  const upsertChain = { select: vi.fn().mockResolvedValue({ error: null, count: 1 }) };
  const from = vi.fn((table: string) => {
    if (table === 'fmv_fixtures') {
      return {
        select: () => ({ eq: () => ({ lte: () => Promise.resolve({ data: pending, error: null }) }) }),
        update: () => updateChain,
      };
    }
    return { upsert: () => upsertChain };
  });
  return { from };
}

describe('syncResults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchPartidosByJornada).mockResolvedValue([finishedPartido]);
    vi.mocked(fetchClasificacion).mockResolvedValue([standing]);
  });

  it('returns empty result when no pending fixtures', async () => {
    const { from } = makeSupabase([]);
    const result = await syncResults({ from } as unknown as Parameters<typeof syncResults>[0]);
    expect(result.errors).toHaveLength(0);
    expect(fetchPartidosByJornada).not.toHaveBeenCalled();
  });

  it('fetches partidos for each distinct jornada_id', async () => {
    const { from } = makeSupabase([
      { fmv_id: '201', jornada_id: '101', group_id: 'g-1' },
      { fmv_id: '202', jornada_id: '101', group_id: 'g-1' },
      { fmv_id: '203', jornada_id: '102', group_id: 'g-1' },
    ]);
    await syncResults({ from } as unknown as Parameters<typeof syncResults>[0]);
    expect(fetchPartidosByJornada).toHaveBeenCalledTimes(2);
  });

  it('fetches standings for each distinct group_id', async () => {
    const { from } = makeSupabase([
      { fmv_id: '201', jornada_id: '101', group_id: 'g-1' },
      { fmv_id: '202', jornada_id: '102', group_id: 'g-2' },
    ]);
    await syncResults({ from } as unknown as Parameters<typeof syncResults>[0]);
    expect(fetchClasificacion).toHaveBeenCalledTimes(2);
  });

  it('skips update when fetched partidos are all still unfinished', async () => {
    vi.mocked(fetchPartidosByJornada).mockResolvedValue([
      { ...finishedPartido, finalizado: false },
    ]);
    const { from } = makeSupabase();
    const result = await syncResults({ from } as unknown as Parameters<typeof syncResults>[0]);
    expect(result.errors).toHaveLength(0);
    expect(result.updated).toBe(0);
  });

  it('records errors per jornada without aborting standings sync', async () => {
    vi.mocked(fetchPartidosByJornada).mockRejectedValue(new Error('api error'));
    const { from } = makeSupabase();
    const result = await syncResults({ from } as unknown as Parameters<typeof syncResults>[0]);
    expect(result.errors.some(e => e.includes('api error'))).toBe(true);
    expect(fetchClasificacion).toHaveBeenCalled();
  });
});
