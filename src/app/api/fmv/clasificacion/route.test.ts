import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { GET } from './route';
import { clasificacion } from '@/test/fixtures/fmv';

// The route calls getClasificacion which fetches from the real FMV URL.
// MSW intercepts those calls via fmvApiHandlers in the default handler list.

function makeReq(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

describe('GET /api/fmv/clasificacion', () => {
  it('returns clasificacion data for a valid grupoId', async () => {
    const req = makeReq('/api/fmv/clasificacion?grupoId=300');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(clasificacion.length);
    expect(body[0].nombre).toBe('CV Alcalá');
  });

  it('returns 400 when grupoId param is missing', async () => {
    const req = makeReq('/api/fmv/clasificacion');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('returns 502 when the FMV API fails', async () => {
    server.use(
      http.get('https://intranet.fmvoley.com/api/competiciones/getClasificacionGrupo', () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    const req = makeReq('/api/fmv/clasificacion?grupoId=300');
    const res = await GET(req);
    expect(res.status).toBe(502);
  });
});
