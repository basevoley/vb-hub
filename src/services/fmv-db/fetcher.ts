// Plain FMV API wrapper for use in sync jobs only.
// No Next.js revalidate cache — sync jobs always want fresh data.
import type {
  FmvTipoCompeticion, FmvCompeticion, FmvDivision, FmvFase, FmvGrupo,
  FmvGrupoData, FmvJornada, FmvPartido, FmvClasificacion,
} from '@/services/fmv/types';

const BASE = 'https://intranet.fmvoley.com/api/competiciones';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`FMV ${path}: HTTP ${res.status}`);
  const json = await res.json();
  return json.content as T;
}

export const fetchTiposCompeticion = () =>
  get<FmvTipoCompeticion[]>('getTiposCompeticion');

export const fetchCompeticiones = (tipoCompeticionId: string) =>
  get<FmvCompeticion[]>(`getCompeticiones?tipoCompeticionId=${tipoCompeticionId}`);

export const fetchDivisiones = (competicionId: string) =>
  get<FmvDivision[]>(`getCompeticionesTemporada?competicionId=${competicionId}`);

export const fetchFases = (competicionTemporadaId: string) =>
  get<FmvFase[]>(`getFasesCompeticion?competicionTemporadaId=${competicionTemporadaId}`);

export const fetchGrupos = (faseId: string) =>
  get<FmvGrupo[]>(`getGruposCompeticion?faseId=${faseId}`);

export const fetchDatosGrupo = (grupoId: string) =>
  get<FmvGrupoData>(`getDatosGrupoCompeticion?grupoId=${grupoId}`);

export const fetchJornadas = (grupoId: string) =>
  get<FmvJornada[]>(`getJornadasGrupo?grupoId=${grupoId}`);

export const fetchPartidosByJornada = (jornadaId: string) =>
  get<FmvPartido[]>(`getPartidosByJornada?jornadaId=${jornadaId}`);

export const fetchClasificacion = (grupoId: string) =>
  get<FmvClasificacion[]>(`getClasificacionGrupo?grupoId=${grupoId}`);
