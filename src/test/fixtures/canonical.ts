import type {
  EnrichedClasificacionRow, EnrichedPartido, GrupoBreadcrumb,
} from '@/services/canonical/types';

export const breadcrumb: GrupoBreadcrumb = {
  grupo: { id: '300', fase_id: '200', nombre: 'Grupo A', external_id: null },
  fase: { id: '200', competicion_id: '100', nombre: 'Liga', orden: 1, tipo_sistema: 'Liga', external_id: null },
  competicion: {
    id: '100',
    federacion_id: 'fed-1',
    temporada_id: 'temp-1',
    categoria_id: 'cat-1',
    nombre: 'Cadete Femenino',
    external_id: null,
    logo_url_externo: null,
    logo_url: null,
  },
};

export function makeClasificacion(overrides: Partial<EnrichedClasificacionRow> = {}): EnrichedClasificacionRow {
  return {
    id: 'cls-1',
    grupo_id: '300',
    equipo_id: 'eq-1',
    posicion: 1,
    puntos: 30,
    jugados: 10,
    ganados: 10,
    ganados3: 8,
    ganados2: 2,
    perdidos: 0,
    perdidos1: 0,
    perdidos0: 0,
    sets_favor: 30,
    sets_contra: 5,
    puntos_favor: 600,
    puntos_contra: 400,
    computed_at: '2024-11-15T10:00:00Z',
    equipo_nombre: 'CV Alcalá',
    logo: null,
    color_local: null,
    ...overrides,
  };
}

export function makePartido(overrides: Partial<EnrichedPartido> = {}): EnrichedPartido {
  return {
    id: 'p-1',
    jornada_id: 'j-1',
    equipo_local_id: 'eq-1',
    equipo_visitante_id: 'eq-2',
    fecha_real: '2024-11-15T10:00:00Z',
    pabellon: 'Pabellón Municipal',
    estado: 'Jugado',
    fuente: 'fmv',
    external_id: null,
    synced_at: null,
    sets_local: 3,
    sets_visitante: 0,
    marcadores: null,
    home_logo: null,
    away_logo: null,
    home_nombre: 'CV Alcalá',
    away_nombre: 'CD Madrid',
    home_color_local: null,
    away_color_visitante: null,
    ...overrides,
  };
}

export const followedTeam = {
  id: 'ft-1',
  grupo_id: '300',
  team_id: 'eq-1',
  team_name: 'CV Alcalá',
};
