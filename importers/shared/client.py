"""Supabase client with typed upsert helpers for every canonical table.

Connects directly to Postgres via psycopg (v3) — bypasses the PostgREST HTTP
layer for all reads and writes, which is orders of magnitude faster for bulk
operations.

Environment variables (loaded from importers/.env then vb-hub/.env.local):
    DATABASE_URL  — Postgres connection string
                    Local:      postgresql://postgres:postgres@127.0.0.1:54322/postgres
                    Production: session-mode pooler string from Supabase dashboard
"""

from __future__ import annotations

import json
import os
import uuid
from dataclasses import asdict
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional

import psycopg
from psycopg.rows import dict_row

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
from dotenv import load_dotenv

_HERE = Path(__file__).resolve().parent.parent          # importers/
_VB_HUB = _HERE.parent                                  # vb-hub/

load_dotenv(_HERE / ".env", override=False)
load_dotenv(_VB_HUB / ".env.local", override=False)


# ── Row serialisation ─────────────────────────────────────────────────────────

def _row(obj: Any) -> dict:
    """Convert a dataclass to a dict, serialising types for psycopg.

    - None values are dropped so DB column defaults fire (NOT NULL DEFAULT now(), etc.)
    - UUIDs stay as uuid.UUID (psycopg handles them natively)
    - date/datetime stay as-is
    - list/dict values are wrapped in psycopg.types.json.Jsonb
    """
    d = asdict(obj) if not isinstance(obj, dict) else dict(obj)
    result: dict = {}
    for k, v in d.items():
        if v is None:
            continue
        if isinstance(v, (list, dict)):
            result[k] = psycopg.types.json.Jsonb(v)
        else:
            result[k] = v
    return result


def _build_upsert_sql(
    table: str,
    columns: list[str],
    conflict_cols: list[str],
    do_nothing: bool = False,
) -> str:
    """Build an INSERT ... ON CONFLICT ... RETURNING * statement."""
    cols_sql = ", ".join(columns)
    placeholders = ", ".join(f"%({c})s" for c in columns)
    conflict_sql = ", ".join(conflict_cols)

    if do_nothing:
        action = "DO NOTHING"
    else:
        update_cols = [c for c in columns if c not in conflict_cols and c != "id"]
        if update_cols:
            set_sql = ", ".join(f"{c} = EXCLUDED.{c}" for c in update_cols)
            action = f"DO UPDATE SET {set_sql}"
        else:
            action = "DO NOTHING"

    return (
        f"INSERT INTO {table} ({cols_sql}) VALUES ({placeholders}) "
        f"ON CONFLICT ({conflict_sql}) {action} "
        f"RETURNING *"
    )


class SupabaseClient:
    """Typed Postgres wrapper using psycopg (v3). One instance per importer run."""

    def __init__(self) -> None:
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise RuntimeError(
                "DATABASE_URL is not set.\n"
                "  Local:      postgresql://postgres:postgres@127.0.0.1:54322/postgres\n"
                "  Production: session-mode pooler string from Supabase dashboard"
            )
        self._conn = psycopg.connect(url, row_factory=dict_row, autocommit=True)

    # ── Generic helpers ───────────────────────────────────────────────────────

    def _upsert(
        self,
        table: str,
        obj: Any,
        conflict_cols: list[str],
        do_nothing: bool = False,
    ) -> dict:
        row = _row(obj)
        columns = list(row.keys())
        sql = _build_upsert_sql(table, columns, conflict_cols, do_nothing)
        with self._conn.cursor() as cur:
            cur.execute(sql, row)
            result = cur.fetchone()
        return result if result else row

    def _fetch_one(self, table: str, **filters: Any) -> Optional[dict]:
        where = " AND ".join(f"{k} = %s" for k in filters)
        sql = f"SELECT * FROM {table} WHERE {where} LIMIT 1"
        with self._conn.cursor() as cur:
            cur.execute(sql, list(filters.values()))
            return cur.fetchone()

    def _fetch_all(self, table: str, columns: str = "*") -> list[dict]:
        with self._conn.cursor() as cur:
            cur.execute(f"SELECT {columns} FROM {table}")
            return cur.fetchall()

    # ── Public generic API ────────────────────────────────────────────────────

    def fetch_one(self, table: str, filters: dict) -> Optional[dict]:
        return self._fetch_one(table, **filters)

    def select_all(self, table: str, columns: str = "*") -> list[dict]:
        return self._fetch_all(table, columns)

    def upsert_batch(
        self,
        table: str,
        rows: list[dict],
        conflict_cols: list[str],
        do_nothing: bool = False,
    ) -> None:
        """Upsert a list of plain dicts into *table* using executemany.

        Rows are normalised to the union of all keys before building the SQL
        so that optional columns (e.g. sets_local) don't cause key errors when
        some rows have them and others don't.  Missing keys map to None → NULL.
        """
        if not rows:
            return
        serialized = [_row(r) for r in rows]
        # Union of all keys, preserving insertion order
        all_keys: list[str] = list(dict.fromkeys(k for r in serialized for k in r))
        # Pad each row with None for any key it doesn't have
        normalized = [{k: r.get(k) for k in all_keys} for r in serialized]
        sql = _build_upsert_sql(table, all_keys, conflict_cols, do_nothing)
        with self._conn.cursor() as cur:
            cur.executemany(sql, normalized)

    # ── Reference tables ──────────────────────────────────────────────────────

    def upsert_federacion(self, obj: Federacion) -> dict:
        return self._upsert("federaciones", obj, ["codigo"])

    def upsert_temporada(self, obj: Temporada) -> dict:
        return self._upsert("temporadas", obj, ["nombre"])

    def upsert_categoria(self, obj: Categoria) -> dict:
        return self._upsert("categorias", obj, ["id"])

    # ── Clubs & teams ─────────────────────────────────────────────────────────

    def upsert_club(self, obj: Club) -> dict:
        return self._upsert("clubes", obj, ["id"])

    def upsert_club_by_name(self, obj: Club) -> dict:
        return self._upsert("clubes", obj, ["federacion_id", "nombre"])

    def upsert_club_alias(self, obj: ClubAlias) -> dict:
        return self._upsert("club_alias", obj, ["alias", "fuente"])

    def upsert_equipo(self, obj: Equipo) -> dict:
        return self._upsert("equipos", obj, ["id"])

    def upsert_equipo_alias(self, obj: EquipoAlias) -> dict:
        return self._upsert("equipo_alias", obj, ["alias", "fuente"])

    # ── Competition hierarchy ─────────────────────────────────────────────────

    def upsert_competicion(self, obj: Competicion) -> dict:
        return self._upsert(
            "competiciones", obj,
            ["federacion_id", "temporada_id", "external_id"],
        )

    def upsert_fase(self, obj: Fase) -> dict:
        if obj.external_id:
            return self._upsert("fases", obj, ["external_id"])
        row = _row(obj)
        with self._conn.cursor() as cur:
            cols = ", ".join(row.keys())
            placeholders = ", ".join(f"%({c})s" for c in row.keys())
            cur.execute(
                f"INSERT INTO fases ({cols}) VALUES ({placeholders}) RETURNING *",
                row,
            )
            return cur.fetchone() or row

    def upsert_grupo(self, obj: Grupo) -> dict:
        if obj.external_id:
            return self._upsert("grupos", obj, ["external_id"])
        row = _row(obj)
        with self._conn.cursor() as cur:
            cols = ", ".join(row.keys())
            placeholders = ", ".join(f"%({c})s" for c in row.keys())
            cur.execute(
                f"INSERT INTO grupos ({cols}) VALUES ({placeholders}) RETURNING *",
                row,
            )
            return cur.fetchone() or row

    def upsert_inscripcion(self, obj: InscripcionGrupo) -> dict:
        return self._upsert(
            "inscripciones_grupo", obj,
            ["grupo_id", "equipo_id"],
            do_nothing=True,
        )

    # ── Calendar & results ────────────────────────────────────────────────────

    def upsert_jornada(self, obj: Jornada) -> dict:
        if obj.external_id:
            return self._upsert("jornadas", obj, ["external_id"])
        row = _row(obj)
        with self._conn.cursor() as cur:
            cols = ", ".join(row.keys())
            placeholders = ", ".join(f"%({c})s" for c in row.keys())
            cur.execute(
                f"INSERT INTO jornadas ({cols}) VALUES ({placeholders}) RETURNING *",
                row,
            )
            return cur.fetchone() or row

    def upsert_partido(self, obj: Partido) -> dict:
        return self._upsert("partidos", obj, ["fuente", "external_id"])

    def upsert_clasificacion(self, obj: Clasificacion) -> dict:
        return self._upsert(
            "clasificaciones", obj,
            ["grupo_id", "equipo_id"],
        )

    # ── Alias resolution ──────────────────────────────────────────────────────

    def resolve_club_alias(self, alias: str, fuente: str) -> Optional[uuid.UUID]:
        row = self._fetch_one("club_alias", alias=alias, fuente=fuente)
        if row:
            return uuid.UUID(str(row["club_id"]))
        return None

    def resolve_equipo_alias(self, alias: str, fuente: str) -> Optional[uuid.UUID]:
        row = self._fetch_one("equipo_alias", alias=alias, fuente=fuente)
        if row:
            return uuid.UUID(str(row["equipo_id"]))
        return None

    # ── Bulk reads ────────────────────────────────────────────────────────────

    def get_all_clubes(self) -> list[dict]:
        return self._fetch_all("clubes", "id, nombre, federacion_id")

    def get_temporada_by_nombre(self, nombre: str) -> Optional[dict]:
        return self._fetch_one("temporadas", nombre=nombre)

    def get_federacion_by_codigo(self, codigo: str) -> Optional[dict]:
        return self._fetch_one("federaciones", codigo=codigo)
