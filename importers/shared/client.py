"""Supabase client with typed upsert helpers for every canonical table.

Environment variables (loaded from importers/.env then vb-hub/.env.local):
    SUPABASE_URL              — project URL
    SUPABASE_SERVICE_ROLE_KEY — service-role key (bypasses RLS)
"""

from __future__ import annotations

import os
import uuid
from dataclasses import asdict
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from supabase import create_client, Client

from .models import (
    Federacion,
    Temporada,
    Categoria,
    Club,
    ClubAlias,
    Equipo,
    EquipoAlias,
    Competicion,
    Fase,
    Grupo,
    InscripcionGrupo,
    Jornada,
    Partido,
    Clasificacion,
)

# ── .env loading ──────────────────────────────────────────────────────────────
# Try importers/.env first, then vb-hub/.env.local.
_HERE = Path(__file__).resolve().parent.parent          # importers/
_VB_HUB = _HERE.parent                                  # vb-hub/

load_dotenv(_HERE / ".env", override=False)
load_dotenv(_VB_HUB / ".env.local", override=False)


def _row(obj: Any) -> dict:
    """Convert a dataclass to a dict, serialising UUIDs to strings and
    dropping keys whose value is None so Supabase uses column defaults."""
    d = asdict(obj) if not isinstance(obj, dict) else dict(obj)
    result: dict = {}
    for k, v in d.items():
        if v is None:
            continue
        if isinstance(v, uuid.UUID):
            result[k] = str(v)
        elif isinstance(v, (datetime, date)):
            result[k] = v.isoformat()
        else:
            result[k] = v
    return result


class SupabaseClient:
    """Typed Supabase wrapper.  One instance per importer run."""

    def __init__(self) -> None:
        url = os.environ["SUPABASE_URL"]
        key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        self._db: Client = create_client(url, key)

    # ── Generic helpers ───────────────────────────────────────────────────────

    def _upsert(self, table: str, obj: Any, on_conflict: str) -> dict:
        row = _row(obj)
        resp = self._db.table(table).upsert(row, on_conflict=on_conflict).execute()
        data = resp.data or []
        return data[0] if data else row

    def _fetch_one(self, table: str, **filters: Any) -> Optional[dict]:
        q = self._db.table(table).select("*")
        for col, val in filters.items():
            q = q.eq(col, str(val) if isinstance(val, uuid.UUID) else val)
        resp = q.limit(1).execute()
        data = resp.data or []
        return data[0] if data else None

    def _fetch_all(self, table: str, columns: str = "*") -> list[dict]:
        resp = self._db.table(table).select(columns).execute()
        return resp.data or []

    # ── Public generic API (used by ETL) ──────────────────────────────────────

    def fetch_one(self, table: str, filters: dict) -> Optional[dict]:
        """Fetch one row matching all filters (exact equality)."""
        q = self._db.table(table).select("*")
        for col, val in filters.items():
            q = q.eq(col, str(val) if isinstance(val, uuid.UUID) else val)
        resp = q.limit(1).execute()
        data = resp.data or []
        return data[0] if data else None

    def select_all(self, table: str, columns: str = "*") -> list[dict]:
        """Fetch all rows from *table*, optionally selecting specific *columns*.

        Paginates in chunks of 1000 to handle tables larger than the API default.
        """
        PAGE = 1000
        all_rows: list[dict] = []
        offset = 0
        while True:
            resp = self._db.table(table).select(columns).range(offset, offset + PAGE - 1).execute()
            page = resp.data or []
            all_rows.extend(page)
            if len(page) < PAGE:
                break
            offset += PAGE
        return all_rows

    def upsert_batch(self, table: str, rows: list[dict], on_conflict: str) -> None:
        """Upsert a list of plain dicts into *table*.  No-op if rows is empty."""
        if not rows:
            return
        serialized = [_row(r) for r in rows]
        self._db.table(table).upsert(serialized, on_conflict=on_conflict).execute()

    # ── Reference tables ──────────────────────────────────────────────────────

    def upsert_federacion(self, obj: Federacion) -> dict:
        return self._upsert("federaciones", obj, on_conflict="codigo")

    def upsert_temporada(self, obj: Temporada) -> dict:
        return self._upsert("temporadas", obj, on_conflict="nombre")

    def upsert_categoria(self, obj: Categoria) -> dict:
        return self._upsert("categorias", obj, on_conflict="id")

    # ── Clubs & teams ─────────────────────────────────────────────────────────

    def upsert_club(self, obj: Club) -> dict:
        return self._upsert("clubes", obj, on_conflict="id")

    def upsert_club_alias(self, obj: ClubAlias) -> dict:
        return self._upsert("club_alias", obj, on_conflict="alias,fuente")

    def upsert_equipo(self, obj: Equipo) -> dict:
        return self._upsert("equipos", obj, on_conflict="id")

    def upsert_equipo_alias(self, obj: EquipoAlias) -> dict:
        return self._upsert("equipo_alias", obj, on_conflict="alias,fuente")

    # ── Competition hierarchy ─────────────────────────────────────────────────

    def upsert_competicion(self, obj: Competicion) -> dict:
        # Fetch existing by natural key to avoid overwriting the PK (which would
        # break FK references from fases on re-runs after a partial failure).
        if obj.external_id:
            existing = self._fetch_one(
                "competiciones",
                federacion_id=obj.federacion_id,
                temporada_id=obj.temporada_id,
                external_id=obj.external_id,
            )
            if existing:
                return existing
        row = _row(obj)
        resp = self._db.table("competiciones").insert(row).execute()
        data = resp.data or []
        return data[0] if data else row

    def upsert_fase(self, obj: Fase) -> dict:
        if obj.external_id:
            existing = self._fetch_one("fases", external_id=obj.external_id)
            if existing:
                return existing
        row = _row(obj)
        resp = self._db.table("fases").insert(row).execute()
        data = resp.data or []
        return data[0] if data else row

    def upsert_grupo(self, obj: Grupo) -> dict:
        if obj.external_id:
            existing = self._fetch_one("grupos", external_id=obj.external_id)
            if existing:
                return existing
        row = _row(obj)
        resp = self._db.table("grupos").insert(row).execute()
        data = resp.data or []
        return data[0] if data else row

    def upsert_inscripcion(self, obj: InscripcionGrupo) -> dict:
        # UNIQUE (grupo_id, equipo_id)
        return self._upsert(
            "inscripciones_grupo", obj,
            on_conflict="grupo_id,equipo_id",
        )

    # ── Calendar & results ────────────────────────────────────────────────────

    def upsert_jornada(self, obj: Jornada) -> dict:
        return self._upsert("jornadas", obj, on_conflict="id")

    def upsert_partido(self, obj: Partido) -> dict:
        # UNIQUE (fuente, external_id)
        return self._upsert("partidos", obj, on_conflict="fuente,external_id")

    def upsert_clasificacion(self, obj: Clasificacion) -> dict:
        # UNIQUE (grupo_id, equipo_id)
        return self._upsert(
            "clasificaciones", obj,
            on_conflict="grupo_id,equipo_id",
        )

    # ── Alias resolution ──────────────────────────────────────────────────────

    def resolve_club_alias(
        self, alias: str, fuente: str
    ) -> Optional[uuid.UUID]:
        """Return the club_id for a known alias, or None if not found."""
        row = self._fetch_one("club_alias", alias=alias, fuente=fuente)
        if row:
            return uuid.UUID(row["club_id"])
        return None

    def resolve_equipo_alias(
        self, alias: str, fuente: str
    ) -> Optional[uuid.UUID]:
        """Return the equipo_id for a known alias, or None if not found."""
        row = self._fetch_one("equipo_alias", alias=alias, fuente=fuente)
        if row:
            return uuid.UUID(row["equipo_id"])
        return None

    # ── Bulk reads used by the normalizer and ETL ─────────────────────────────

    def get_all_clubes(self) -> list[dict]:
        """Return all rows from clubes (id, nombre, federacion_id)."""
        return self._fetch_all("clubes", columns="id,nombre,federacion_id")

    def get_temporada_by_nombre(self, nombre: str) -> Optional[dict]:
        """Return the temporada row matching *nombre*, or None."""
        return self._fetch_one("temporadas", nombre=nombre)

    def get_federacion_by_codigo(self, codigo: str) -> Optional[dict]:
        """Return the federacion row matching *codigo*, or None."""
        return self._fetch_one("federaciones", codigo=codigo)
