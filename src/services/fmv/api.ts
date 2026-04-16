import type {
  FmvTipoCompeticion, FmvCompeticion, FmvDivision, FmvFase, FmvGrupo,
  FmvGrupoData, FmvJornada, FmvJornadaCalendario, FmvPartido,
  FmvClasificacion,
} from './types';

const BASE = 'https://intranet.fmvoley.com/api/competiciones';

// Revalidation intervals
const TTL_STRUCTURE = 86400;  // 24 h — tipos, categorías, divisiones, fases, grupos
const TTL_RESULTS   = 1800;   // 30 min — standings, match results

async function get<T>(path: string, revalidate: number): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`FMV ${path}: HTTP ${res.status}`);
  const json = await res.json();
  return json.content as T;
}

export const getTiposCompeticion = () =>
  get<FmvTipoCompeticion[]>('getTiposCompeticion', TTL_STRUCTURE);

export const getCompeticiones = (tipoCompeticionId: string) =>
  get<FmvCompeticion[]>(`getCompeticiones?tipoCompeticionId=${tipoCompeticionId}`, TTL_STRUCTURE);

export const getDivisiones = (competicionId: string) =>
  get<FmvDivision[]>(`getCompeticionesTemporada?competicionId=${competicionId}`, TTL_STRUCTURE);

export const getFases = (competicionTemporadaId: string) =>
  get<FmvFase[]>(`getFasesCompeticion?competicionTemporadaId=${competicionTemporadaId}`, TTL_STRUCTURE);

export const getGrupos = (faseId: string) =>
  get<FmvGrupo[]>(`getGruposCompeticion?faseId=${faseId}`, TTL_STRUCTURE);

export const getDatosGrupo = (grupoId: string) =>
  get<FmvGrupoData>(`getDatosGrupoCompeticion?grupoId=${grupoId}`, TTL_STRUCTURE);

export const getJornadaActual = (grupoId: string) =>
  get<FmvJornada>(`getJornadaActualGrupo?grupoId=${grupoId}`, TTL_RESULTS);

export const getJornadaProxima = (grupoId: string) =>
  get<FmvJornada>(`getJornadaProximaGrupo?grupoId=${grupoId}`, TTL_RESULTS);

export const getJornadas = (grupoId: string) =>
  get<FmvJornada[]>(`getJornadasGrupo?grupoId=${grupoId}`, TTL_RESULTS);

export const getCalendario = (grupoId: string) =>
  get<FmvJornadaCalendario[]>(`getJornadasCalendario?grupoId=${grupoId}`, TTL_RESULTS);

export const getPartidosByJornada = (jornadaId: string) =>
  get<FmvPartido[]>(`getPartidosByJornada?jornadaId=${jornadaId}`, TTL_RESULTS);

export const getClasificacion = (grupoId: string) =>
  get<FmvClasificacion[]>(`getClasificacionGrupo?grupoId=${grupoId}`, TTL_RESULTS);
