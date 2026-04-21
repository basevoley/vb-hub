import { http, HttpResponse } from 'msw';
import { competiciones, divisiones, fases, grupos, clasificacion, jornada, makePartido, grupoData, followedTeam } from '../fixtures/fmv';
import { publishedEvents, makeEvent } from '../fixtures/events';

const FMV = 'https://intranet.fmvoley.com/api/competiciones';

/** Handlers for the external FMV API — used in services/fmv/api.test.ts */
export const fmvApiHandlers = [
  http.get(`${FMV}/getTiposCompeticion`, () =>
    HttpResponse.json({ content: [{ id: '1', nombre: 'Federadas', es_federada: '1', tiene_agrupaciones: '0', es_circuito: '0' }] }),
  ),
  http.get(`${FMV}/getCompeticiones`, () =>
    HttpResponse.json({ content: competiciones }),
  ),
  http.get(`${FMV}/getCompeticionesTemporada`, () =>
    HttpResponse.json({ content: divisiones }),
  ),
  http.get(`${FMV}/getFasesCompeticion`, () =>
    HttpResponse.json({ content: fases }),
  ),
  http.get(`${FMV}/getGruposCompeticion`, () =>
    HttpResponse.json({ content: grupos }),
  ),
  http.get(`${FMV}/getDatosGrupoCompeticion`, () =>
    HttpResponse.json({ content: grupoData }),
  ),
  http.get(`${FMV}/getClasificacionGrupo`, () =>
    HttpResponse.json({ content: clasificacion }),
  ),
  http.get(`${FMV}/getJornadaActualGrupo`, () =>
    HttpResponse.json({ content: jornada }),
  ),
  http.get(`${FMV}/getJornadaProximaGrupo`, () =>
    HttpResponse.json({ content: { ...jornada, id: 11, numero: '11' } }),
  ),
  http.get(`${FMV}/getJornadasGrupo`, () =>
    HttpResponse.json({ content: [jornada, { ...jornada, id: 11, numero: '11' }] }),
  ),
  http.get(`${FMV}/getPartidosByJornada`, () =>
    HttpResponse.json({ content: [makePartido()] }),
  ),
];

/** Handlers for internal Next.js API routes — used in component tests */
export const internalApiHandlers = [
  http.get('/api/user/connected-accounts', () => HttpResponse.json([])),
  http.delete('/api/user/connected-accounts', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/matches/:id/streams', () =>
    HttpResponse.json({ streamId: 'stream-1', matchId: 'match-1', watchUrl: 'https://youtube.com/watch?v=mock', streamKey: 'sk-mock' }, { status: 201 }),
  ),
  http.get('/api/fmv/divisiones', () => HttpResponse.json(divisiones)),
  http.get('/api/fmv/fases', () => HttpResponse.json(fases)),
  http.get('/api/fmv/grupos', () => HttpResponse.json(grupos)),
  http.get('/api/fmv/clasificacion', () => HttpResponse.json(clasificacion)),
  http.post('/api/user/teams', () =>
    HttpResponse.json(followedTeam, { status: 201 }),
  ),
  http.delete('/api/user/teams', () => new HttpResponse(null, { status: 204 })),
  http.get('/api/events', () => HttpResponse.json(publishedEvents)),
  http.post('/api/events', () => HttpResponse.json(makeEvent(), { status: 201 })),
  http.get('/api/events/:id', ({ params }) =>
    HttpResponse.json(makeEvent({ id: params.id as string })),
  ),
  http.patch('/api/events/:id', ({ params }) =>
    HttpResponse.json(makeEvent({ id: params.id as string, status: 'published' })),
  ),
  http.delete('/api/events/:id', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/events/suggest', () => HttpResponse.json(makeEvent({ status: 'pending' }), { status: 201 })),
];

export const handlers = [...fmvApiHandlers, ...internalApiHandlers];
