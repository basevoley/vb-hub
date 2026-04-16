import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import {
  getCompeticiones, getDivisiones, getFases, getGrupos,
  getClasificacion, getJornadaActual, getJornadaProxima,
  getJornadas, getPartidosByJornada, getDatosGrupo,
} from './api';
import { competiciones, divisiones, fases, grupos, clasificacion, jornada, makePartido, grupoData } from '@/test/fixtures/fmv';

const FMV = 'https://intranet.fmvoley.com/api/competiciones';

describe('FMV API service', () => {
  describe('getCompeticiones', () => {
    it('returns competiciones array for a given tipo', async () => {
      const result = await getCompeticiones('1');
      expect(result).toEqual(competiciones);
    });

    it('throws on non-OK HTTP response', async () => {
      server.use(http.get(`${FMV}/getCompeticiones`, () =>
        HttpResponse.json({}, { status: 500 }),
      ));
      await expect(getCompeticiones('1')).rejects.toThrow('HTTP 500');
    });
  });

  describe('getDivisiones', () => {
    it('returns divisions for a competition', async () => {
      const result = await getDivisiones('1');
      expect(result).toEqual(divisiones);
    });
  });

  describe('getFases', () => {
    it('returns phases for a division', async () => {
      const result = await getFases('100');
      expect(result).toEqual(fases);
    });
  });

  describe('getGrupos', () => {
    it('returns groups for a phase', async () => {
      const result = await getGrupos('200');
      expect(result).toEqual(grupos);
    });
  });

  describe('getDatosGrupo', () => {
    it('returns group metadata', async () => {
      const result = await getDatosGrupo('300');
      expect(result.competicion).toBe('Cadete Femenino');
      expect(result.division).toBe('1ª División');
      expect(result.fase).toBe('Liga');
    });
  });

  describe('getClasificacion', () => {
    it('returns standings rows for a group', async () => {
      const result = await getClasificacion('300');
      expect(result).toHaveLength(2);
      expect(result[0].nombre).toBe('CV Alcalá');
      expect(result[0].club_Id).toBe('club1');
      expect(result[1].posicion).toBe('2');
    });

    it('throws on HTTP error', async () => {
      server.use(http.get(`${FMV}/getClasificacionGrupo`, () =>
        HttpResponse.json({}, { status: 404 }),
      ));
      await expect(getClasificacion('999')).rejects.toThrow('HTTP 404');
    });
  });

  describe('getJornadaActual', () => {
    it('returns current jornada', async () => {
      const result = await getJornadaActual('300');
      expect(result.id).toBe(jornada.id);
      expect(result.numero).toBe('10');
    });
  });

  describe('getJornadaProxima', () => {
    it('returns next jornada', async () => {
      const result = await getJornadaProxima('300');
      expect(result.numero).toBe('11');
    });
  });

  describe('getJornadas', () => {
    it('returns all jornadas for a group', async () => {
      const result = await getJornadas('300');
      expect(result).toHaveLength(2);
      expect(result[0].numero).toBe('10');
    });
  });

  describe('getPartidosByJornada', () => {
    it('returns matches for a jornada', async () => {
      const result = await getPartidosByJornada('10');
      expect(result).toHaveLength(1);
      expect(result[0].equipo_local).toBe('CV Alcalá');
      expect(result[0].clubLocalId).toBe('club1');
    });

    it('correctly identifies match as finalizado', async () => {
      const result = await getPartidosByJornada('10');
      expect(result[0].finalizado).toBe(true);
    });

    it('handles upcoming (unfinalizado) matches', async () => {
      server.use(http.get(`${FMV}/getPartidosByJornada`, () =>
        HttpResponse.json({ content: [makePartido({ finalizado: false, sets_local: '0', sets_visitante: '0' })] }),
      ));
      const result = await getPartidosByJornada('11');
      expect(result[0].finalizado).toBe(false);
    });
  });
});
