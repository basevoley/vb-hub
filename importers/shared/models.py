"""Dataclasses mirroring the canonical schema tables."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Optional


# ── Reference tables ─────────────────────────────────────────────────────────

@dataclass
class Federacion:
    codigo: str
    nombre: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    api_base: Optional[str] = None
    logo_url_externo: Optional[str] = None
    logo_url: Optional[str] = None
    created_at: Optional[datetime] = None


@dataclass
class Temporada:
    nombre: str                         # e.g. '2025/2026'
    fecha_inicio: date
    fecha_fin: date
    id: uuid.UUID = field(default_factory=uuid.uuid4)


@dataclass
class Categoria:
    nombre: str
    genero: str                         # 'Masculino' | 'Femenino' | 'Mixto'
    id: uuid.UUID = field(default_factory=uuid.uuid4)


# ── Clubs & teams ─────────────────────────────────────────────────────────────

@dataclass
class Club:
    federacion_id: uuid.UUID
    nombre: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    localidad: Optional[str] = None
    logo_url_externo: Optional[str] = None
    logo_url: Optional[str] = None
    external_id: Optional[str] = None
    created_at: Optional[datetime] = None


@dataclass
class ClubAlias:
    club_id: uuid.UUID
    alias: str
    fuente: str                         # 'fmv' | 'favb' | 'manual'
    id: uuid.UUID = field(default_factory=uuid.uuid4)


@dataclass
class Equipo:
    club_id: uuid.UUID
    temporada_id: uuid.UUID
    nombre_comercial: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    color_local: Optional[str] = None
    color_visitante: Optional[str] = None


@dataclass
class EquipoAlias:
    equipo_id: uuid.UUID
    alias: str
    fuente: str                         # 'fmv' | 'favb' | 'manual'
    id: uuid.UUID = field(default_factory=uuid.uuid4)


# ── Competition hierarchy ─────────────────────────────────────────────────────

@dataclass
class Competicion:
    federacion_id: uuid.UUID
    temporada_id: uuid.UUID
    categoria_id: uuid.UUID
    nombre: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    external_id: Optional[str] = None
    logo_url_externo: Optional[str] = None
    logo_url: Optional[str] = None
    tipo_competicion: str = 'Liga'  # 'Liga' | 'Torneo'
    modalidad: str = 'Pista'  # 'Pista' | 'Playa' | 'Nieve'


@dataclass
class Fase:
    competicion_id: uuid.UUID
    nombre: str
    orden: int
    tipo_sistema: str                   # 'Liga' | 'Eliminatoria'
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    external_id: Optional[str] = None


@dataclass
class Grupo:
    fase_id: uuid.UUID
    nombre: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    external_id: Optional[str] = None


@dataclass
class InscripcionGrupo:
    grupo_id: uuid.UUID
    equipo_id: uuid.UUID
    id: uuid.UUID = field(default_factory=uuid.uuid4)


# ── Calendar & results ────────────────────────────────────────────────────────

@dataclass
class Jornada:
    grupo_id: uuid.UUID
    numero: int
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    fecha_teorica: Optional[date] = None
    external_id: Optional[str] = None


@dataclass
class Partido:
    jornada_id: uuid.UUID
    estado: str                         # 'Programado' | 'Jugado' | 'Aplazado' | 'Suspendido'
    fuente: str                         # 'fmv' | 'favb' | 'fcvb'
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    equipo_local_id: Optional[uuid.UUID] = None
    equipo_visitante_id: Optional[uuid.UUID] = None
    fecha_real: Optional[datetime] = None
    pabellon: Optional[str] = None
    external_id: Optional[str] = None
    synced_at: Optional[datetime] = None
    sets_local: Optional[int] = None   # NULL until estado = 'Jugado'
    sets_visitante: Optional[int] = None
    marcadores: Optional[Any] = None   # jsonb: [{set:1, local:25, visitante:20}, ...]


# ── Standings cache ───────────────────────────────────────────────────────────

@dataclass
class Clasificacion:
    grupo_id: uuid.UUID
    equipo_id: uuid.UUID
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    posicion: int = 0
    puntos: int = 0
    jugados: int = 0
    ganados: int = 0
    ganados3: int = 0
    ganados2: int = 0
    perdidos: int = 0
    perdidos1: int = 0
    perdidos0: int = 0
    sets_favor: int = 0
    sets_contra: int = 0
    puntos_favor: int = 0
    puntos_contra: int = 0
    computed_at: Optional[datetime] = None
