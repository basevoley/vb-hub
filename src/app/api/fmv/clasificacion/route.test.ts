import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

const clasificacionRow = {
  id: 'c1', grupo_id: '300', equipo_id: '1',
  posicion: 1, puntos: 10, jugados: 4,
  ganados: 3, ganados3: 2, ganados2: 1, perdidos: 1,
  perdidos1: 1, perdidos0: 0, sets_favor: 10,
  sets_contra: 4, puntos_favor: 300, puntos_contra: 200,
  computed_at: '2026-01-01',
};

const equipoRow = {
  id: '1', club_id: '42', temporada_id: 't1',
  nombre_comercial: 'CV Alcalá', color_local: '#fff', color_visitante: '#000',
};

const clubRow = {
  id: '42', federacion_id: 'f1', nombre: 'Club Alcalá',
  localidad: 'Alcalá', logo_url: 'img.png', logo_url_externo: null,
  created_at: '2026-01-01',
};

vi.mock('@/lib/supabase/api', () => ({
  createApiClient: vi.fn().mockResolvedValue({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          order: () => ({ data: table === 'clasificaciones' ? [clasificacionRow] : [] }),
        }),
        in: () => ({
          data: table === 'equipos' ? [equipoRow] : table === 'clubes' ? [clubRow] : [],
        }),
      }),
    }),
  }),
}));

function makeReq(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

describe('GET /api/fmv/clasificacion', () => {
  it('returns clasificacion as a bare array for a valid grupoId', async () => {
    const req = makeReq('/api/fmv/clasificacion?grupoId=300');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe('1');
    expect(body[0].nombre).toBe('CV Alcalá');
    expect(body[0].posicion).toBe(1);
    expect(body[0].puntos).toBe(10);
  });

  it('returns 400 when grupoId param is missing', async () => {
    const req = makeReq('/api/fmv/clasificacion');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });
});
