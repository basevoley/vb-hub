import { describe, it, expect, vi } from 'vitest';
import { getClasificacionAtJornada } from '../queries';

// Equipo + club rows used by fetchEquiposWithClubs inside the function
const makeEquipo = (id: string) => ({
  id, club_id: `club-${id}`, temporada_id: 't1',
  nombre_comercial: `Equipo ${id}`, color_local: null, color_visitante: null,
});
const makeClub = (id: string) => ({
  id: `club-${id}`, federacion_id: 'f1', nombre: `Club ${id}`,
  localidad: null, logo_url: null, logo_url_externo: null, created_at: '2026-01-01',
});

// Builds a Supabase mock.
// Query shape per table:
//   jornadas  → select().eq().lte()            → { data: [{ id: 'j1' }] }
//   partidos  → select().in().eq().not().not() → { data: partidosResult }
//   equipos   → select().in()                  → { data: equipoRows }
//   clubes    → select().in()                  → { data: clubRows }
function makeMock(partidosResult: unknown[], equipoIds: string[] = []) {
  const equipoRows = equipoIds.map(makeEquipo);
  const clubRows = equipoIds.map(id => makeClub(id));

  return {
    from: (table: string) => ({
      select: () => ({
        // jornadas: .eq('grupo_id').lte('numero') → jornada ids
        eq: () => ({
          lte: () => ({ data: table === 'jornadas' ? [{ id: 'j1' }] : [] }),
          // equipos/clubes: .eq() used in other queries — not hit here
          in: () => ({ data: table === 'equipos' ? equipoRows : table === 'clubes' ? clubRows : [] }),
        }),
        // partidos: .in('jornada_id').eq('estado').not().not()
        in: () => ({
          eq: () => ({
            not: () => ({
              not: () => ({ data: table === 'partidos' ? partidosResult : [] }),
            }),
          }),
          // equipos/clubes: .in('id')
          data: table === 'equipos' ? equipoRows : table === 'clubes' ? clubRows : [],
        }),
      }),
    }),
  } as unknown as Parameters<typeof getClasificacionAtJornada>[0];
}

// Partido fixture helper
const p = (
  home: string, away: string,
  sL: number, sV: number,
  estado = 'Jugado',
) => ({ equipo_local_id: home, equipo_visitante_id: away, sets_local: sL, sets_visitante: sV, estado });

describe('getClasificacionAtJornada', () => {
  it('returns [] when no partidos exist', async () => {
    const supabase = makeMock([]);
    const result = await getClasificacionAtJornada(supabase, 'g1', 3, false);
    expect(result).toEqual([]);
  });

  it('standard points: 3-0 win gives 3pts/0pts', async () => {
    const supabase = makeMock([p('A', 'B', 3, 0)], ['A', 'B']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    const a = rows.find(r => r.equipo_id === 'A')!;
    const b = rows.find(r => r.equipo_id === 'B')!;
    expect(a.puntos).toBe(3);
    expect(b.puntos).toBe(0);
    expect(a.ganados3).toBe(1);
    expect(b.perdidos0).toBe(1);
  });

  it('standard points: 3-2 win gives 2pts/1pt', async () => {
    const supabase = makeMock([p('A', 'B', 3, 2)], ['A', 'B']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    const a = rows.find(r => r.equipo_id === 'A')!;
    const b = rows.find(r => r.equipo_id === 'B')!;
    expect(a.puntos).toBe(2);
    expect(b.puntos).toBe(1);
    expect(a.ganados2).toBe(1);
    expect(b.perdidos1).toBe(1);
  });

  it('flat-2 points: any win gives 2pts/1pt regardless of sets', async () => {
    const supabase = makeMock([p('A', 'B', 3, 0)], ['A', 'B']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, true);
    const a = rows.find(r => r.equipo_id === 'A')!;
    const b = rows.find(r => r.equipo_id === 'B')!;
    expect(a.puntos).toBe(2);
    expect(b.puntos).toBe(1);
    // win-type breakdown not tracked in flat-2
    expect(a.ganados3).toBe(0);
  });

  it('increments jugados for both teams', async () => {
    const supabase = makeMock([
      p('A', 'B', 3, 0),
      p('A', 'C', 3, 1),
      p('B', 'C', 3, 2),
    ], ['A', 'B', 'C']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 3, false);
    const a = rows.find(r => r.equipo_id === 'A')!;
    const b = rows.find(r => r.equipo_id === 'B')!;
    const c = rows.find(r => r.equipo_id === 'C')!;
    expect(a.jugados).toBe(2);
    expect(b.jugados).toBe(2);
    expect(c.jugados).toBe(2);
  });

  it('assigns posicion starting at 1', async () => {
    const supabase = makeMock([
      p('A', 'B', 3, 0),
      p('C', 'D', 3, 0),
    ], ['A', 'B', 'C', 'D']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    const positions = rows.map(r => r.posicion).sort((a, b) => a - b);
    expect(positions).toEqual([1, 2, 3, 4]);
  });

  it('sorts by puntos DESC then ganados DESC', async () => {
    // A beats B (3pts), C beats D (3pts), then A beats C (3pts more)
    const supabase = makeMock([
      p('A', 'B', 3, 0),
      p('C', 'D', 3, 0),
      p('A', 'C', 3, 0),
    ], ['A', 'B', 'C', 'D']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 2, false);
    expect(rows[0].equipo_id).toBe('A'); // 6pts, 2 wins
    expect(rows[1].equipo_id).toBe('C'); // 3pts, 1 win
  });

  it('accumulates sets_favor and sets_contra correctly', async () => {
    const supabase = makeMock([p('A', 'B', 3, 1)], ['A', 'B']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    const a = rows.find(r => r.equipo_id === 'A')!;
    const b = rows.find(r => r.equipo_id === 'B')!;
    expect(a.sets_favor).toBe(3);
    expect(a.sets_contra).toBe(1);
    expect(b.sets_favor).toBe(1);
    expect(b.sets_contra).toBe(3);
  });

  it('skips partidos with null team ids', async () => {
    const supabase = makeMock([
      { equipo_local_id: null, equipo_visitante_id: 'B', sets_local: 3, sets_visitante: 0 },
    ]);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    expect(rows).toEqual([]);
  });

  it('populates required Clasificacion fields on computed rows', async () => {
    const supabase = makeMock([p('A', 'B', 3, 0)], ['A', 'B']);
    const rows = await getClasificacionAtJornada(supabase, 'g1', 1, false);
    for (const row of rows) {
      expect(typeof row.id).toBe('string');
      expect(row.grupo_id).toBe('g1');
      expect(typeof row.computed_at).toBe('string');
      expect(row.posicion).toBeGreaterThan(0);
    }
  });
});
