import type {
  FmvCompeticion, FmvDivision, FmvFase, FmvGrupo,
  FmvGrupoData, FmvClasificacion, FmvPartido, FmvJornada,
} from '@/services/fmv/types';

export const competiciones: FmvCompeticion[] = [
  { id: '1', nombre_comp: 'Cadete Femenino', categoria_sexo: 'Cadete F', categoria: 'Cadete', sexo: 'F' },
  { id: '2', nombre_comp: 'Juvenil Masculino', categoria_sexo: 'Juvenil M', categoria: 'Juvenil', sexo: 'M' },
];

export const divisiones: FmvDivision[] = [
  { id: '100', nombre: '1ª División' },
  { id: '101', nombre: '2ª División' },
];

export const fases: FmvFase[] = [
  { id: '200', nombre: 'Liga' },
  { id: '201', nombre: 'Playoff' },
];

export const grupos: FmvGrupo[] = [
  { id: '300', nombre: 'Grupo A' },
  { id: '301', nombre: 'Grupo B' },
];

export const grupoData: FmvGrupoData = {
  id: 300,
  nombre: 'Grupo A',
  fase: 'Liga',
  division: '1ª División',
  competicion: 'Cadete Femenino',
  tipoCompeticion: 'Federada',
  rutaCompleta: 'Federada / Cadete Femenino / 1ª División / Liga / Grupo A',
};

export function makeClasificacion(overrides: Partial<FmvClasificacion> = {}): FmvClasificacion {
  return {
    id: 1,
    equipoId: 'eq1',
    nombre: 'CV Alcalá',
    posicion: '1',
    puntos: '30',
    jugados: '10',
    ganados: '10',
    ganados3: '8',
    ganados2: '2',
    perdidos: '0',
    perdidos1: '0',
    perdidos0: '0',
    empatados: '0',
    no_presentados: '0',
    sets_a_favor: '30',
    sets_en_contra: '5',
    puntos_a_favor: '600',
    puntos_en_contra: '400',
    sanciones: '0',
    club_Id: 'club1',
    imagen: '',
    ...overrides,
  };
}

export const clasificacion: FmvClasificacion[] = [
  makeClasificacion({ id: 1, nombre: 'CV Alcalá', club_Id: 'club1', posicion: '1', puntos: '30' }),
  makeClasificacion({ id: 2, equipoId: 'eq2', nombre: 'CD Madrid', club_Id: 'club2', posicion: '2', puntos: '24', ganados: '8', perdidos: '2' }),
];

export const jornada: FmvJornada = {
  id: 10,
  fecha: '15/11/2024',
  numero: '10',
};

export function makePartido(overrides: Partial<FmvPartido> = {}): FmvPartido {
  return {
    id: 1,
    fecha_hora: '2024-11-15 10:00:00',
    fecha: '15/11/2024',
    hora: '10:00',
    dia_hora: 'Viernes 15/11/2024 10:00',
    pista: null,
    pabellon: 'Pabellón Municipal',
    img_local: '',
    img_visitante: '',
    equipo_local: 'CV Alcalá',
    equipo_visitante: 'CD Madrid',
    puntos_local: '3',
    puntos_visitante: '0',
    sets_local: '3',
    sets_visitante: '0',
    puntos_local_juego_1: '25',
    puntos_visitante_juego_1: '15',
    puntos_local_juego_2: '25',
    puntos_visitante_juego_2: '18',
    puntos_local_juego_3: '25',
    puntos_visitante_juego_3: '20',
    puntos_local_juego_4: '0',
    puntos_visitante_juego_4: '0',
    puntos_local_juego_5: '0',
    puntos_visitante_juego_5: '0',
    clubLocalId: 'club1',
    clubVisitanteId: 'club2',
    finalizado: true,
    ...overrides,
  };
}

export const followedTeam = {
  id: 'ft-1',
  grupo_id: '300',
  team_id: 'club1',
  team_name: 'CV Alcalá',
};
