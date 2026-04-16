export interface FmvTipoCompeticion {
  id: string;
  nombre: string;
  es_federada: string;
  tiene_agrupaciones: string;
  es_circuito: string;
}

export interface FmvCompeticion {
  id: string;
  nombre_comp: string;
  categoria_sexo: string;
  categoria: string;
  sexo: string;
}

export interface FmvDivision {
  id: string;
  nombre: string;
}

export interface FmvFase {
  id: string;
  nombre: string;
}

export interface FmvGrupo {
  id: string;
  nombre: string;
}

export interface FmvGrupoData {
  id: number;
  nombre: string;
  fase: string;
  division: string;
  competicion: string;
  tipoCompeticion: string;
  rutaCompleta: string;
}

export interface FmvJornada {
  id: number;
  fecha: string;
  numero: string;
}

export interface FmvPartido {
  id: number;
  fecha_hora: string;
  fecha: string;
  hora: string;
  dia_hora: string;
  pista: string | null;
  pabellon: string;
  direccion?: string;
  coord1?: string;
  coord2?: string;
  img_local: string;
  img_visitante: string;
  arb1?: string;
  arb2?: string;
  equipo_local: string;
  equipo_visitante: string;
  puntos_local: string;
  puntos_visitante: string;
  sets_local: string;
  sets_visitante: string;
  puntos_local_juego_1: string;
  puntos_visitante_juego_1: string;
  puntos_local_juego_2: string;
  puntos_visitante_juego_2: string;
  puntos_local_juego_3: string;
  puntos_visitante_juego_3: string;
  puntos_local_juego_4: string;
  puntos_visitante_juego_4: string;
  puntos_local_juego_5: string;
  puntos_visitante_juego_5: string;
  clubLocalId: string;
  clubVisitanteId: string;
  finalizado: boolean;
  esAplazado?: boolean;
  ubicacion?: string | null;
}

export interface FmvPartidoCalendario {
  id: number;
  fecha_hora: string;
  fecha: string;
  hora: string;
  dia_hora: string;
  pista: string | null;
  pabellon: string;
  img_local: string;
  img_visitante: string;
  equipo_local: string;
  equipo_visitante: string;
  clubLocalId: string;
  clubVisitanteId: string;
  esAplazado: boolean;
}

export interface FmvJornadaCalendario extends FmvJornada {
  partidos: FmvPartidoCalendario[];
}

export interface FmvClasificacion {
  id: number;
  equipoId: string;
  nombre: string;
  posicion: string;
  puntos: string;
  jugados: string;
  ganados: string;
  ganados3: string;
  ganados2: string;
  perdidos: string;
  perdidos1: string;
  perdidos0: string;
  empatados: string;
  no_presentados: string;
  sets_a_favor: string;
  sets_en_contra: string;
  puntos_a_favor: string;
  puntos_en_contra: string;
  sanciones: string;
  club_Id: string;
  imagen: string;
}
