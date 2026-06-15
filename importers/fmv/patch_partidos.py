"""Patch: insert missing partidos and inscripciones from all fmv_fixtures.

The original ETL only processed the first 1000 fmv_fixtures rows due to the
missing pagination in select_all().  This patch rebuilds equipo_map and
jornada_map from existing canonical data, then inserts all missing partidos
and inscripciones_grupo.

Run from vb-hub/importers/:
    python -m fmv.patch_partidos
"""
from __future__ import annotations

import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.client import SupabaseClient


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _parse_fecha_hora(fecha: str, hora: str):
    from datetime import datetime, timezone
    fecha = (fecha or "").strip()
    hora = (hora or "").strip()
    if not fecha:
        return None
    raw = f"{fecha} {hora}".strip()
    for fmt in ("%d/%m/%Y %H:%M", "%Y-%m-%d %H:%M", "%d/%m/%Y", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(raw, fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def _int(value, default: int = 0) -> int:
    if value is None:
        return default
    try:
        return int(value)
    except (ValueError, TypeError):
        return default


def run(db: SupabaseClient) -> None:
    from datetime import datetime, timezone
    print("=== Patch: missing partidos from all fmv_fixtures ===")

    # ── Rebuild lookup tables from existing canonical data ────────────────────

    # fmv_club_id -> canonical club_id (via club_alias)
    fmv_clubs = db.select_all("fmv_clubs", "fmv_id,nombre")
    club_aliases = db.select_all("club_alias", "club_id,alias,fuente")
    alias_to_club: dict[str, str] = {
        a["alias"]: a["club_id"] for a in club_aliases if a["fuente"] == "fmv"
    }
    fmv_club_to_canonical: dict[str, str] = {}
    for c in fmv_clubs:
        canon_id = alias_to_club.get(c["nombre"])
        if canon_id:
            fmv_club_to_canonical[c["fmv_id"]] = canon_id

    # (canonical_club_id, nombre_comercial) -> equipo_id
    existing_equipos = db.select_all("equipos", "id,club_id,nombre_comercial")
    equipo_map: dict[tuple[str, str], str] = {
        (e["club_id"], e["nombre_comercial"]): e["id"] for e in existing_equipos
    }
    print(f"  {len(equipo_map)} equipos in canonical")

    # fmv_jornada.fmv_id -> canonical jornada id
    canonical_jornadas = db.select_all("jornadas", "id,external_id")
    jornada_map: dict[str, str] = {
        j["external_id"]: j["id"] for j in canonical_jornadas if j.get("external_id")
    }
    print(f"  {len(jornada_map)} jornadas in canonical")

    # existing canonical partidos external_ids to avoid duplicates
    existing_externos = {
        r["external_id"]
        for r in db.select_all("partidos", "external_id")
        if r.get("external_id")
    }
    print(f"  {len(existing_externos)} partidos already in canonical")

    # ── Process ALL fmv_fixtures ──────────────────────────────────────────────
    fixtures = db.select_all("fmv_fixtures")
    print(f"  {len(fixtures)} fmv_fixtures to process")

    now_iso = datetime.now(timezone.utc).isoformat()

    partido_rows: list[dict] = []
    # Track new inscripciones: (grupo_id, equipo_id)
    new_inscripciones: set[tuple[str, str]] = set()
    insc_rows: list[dict] = []

    # Existing inscripciones to avoid re-inserting
    existing_inscs = {
        (r["grupo_id"], r["equipo_id"])
        for r in db.select_all("inscripciones_grupo", "grupo_id,equipo_id")
    }

    # fmv_jornada_id -> canonical grupo_id (for inscripciones)
    fmv_jornada_to_grupo: dict[str, str] = {}
    for j in canonical_jornadas:
        if j.get("external_id"):
            # jornada has grupo_id
            pass  # we need grupo_id in jornadas
    canonical_jornadas_full = db.select_all("jornadas", "id,grupo_id,external_id")
    jornada_to_grupo: dict[str, str] = {
        j["id"]: j["grupo_id"] for j in canonical_jornadas_full
    }

    for f in fixtures:
        fmv_id = f.get("fmv_id", "")
        if fmv_id in existing_externos:
            continue  # already inserted

        jornada_id = jornada_map.get(str(f.get("jornada_id", "")))
        if not jornada_id:
            continue

        # Resolve teams
        local_club_id = fmv_club_to_canonical.get(str(f.get("club_local_id", "")))
        visitante_club_id = fmv_club_to_canonical.get(str(f.get("club_visitante_id", "")))
        eq_local_id = equipo_map.get((local_club_id, f.get("equipo_local", ""))) if local_club_id else None
        eq_visitante_id = equipo_map.get((visitante_club_id, f.get("equipo_visitante", ""))) if visitante_club_id else None

        # Add inscripciones for teams in this group
        grupo_id = jornada_to_grupo.get(jornada_id)
        if grupo_id:
            for eid in (eq_local_id, eq_visitante_id):
                if eid:
                    k = (grupo_id, eid)
                    if k not in existing_inscs and k not in new_inscripciones:
                        new_inscripciones.add(k)
                        insc_rows.append({"id": _new_uuid(), "grupo_id": grupo_id, "equipo_id": eid})

        es_aplazado = bool(f.get("es_aplazado", False))
        finalizado = bool(f.get("finalizado", False))
        if es_aplazado:
            estado = "Aplazado"
        elif finalizado:
            estado = "Jugado"
        else:
            estado = "Programado"

        fecha_real = _parse_fecha_hora(f.get("fecha", ""), f.get("hora", ""))

        row: dict = {
            "id": _new_uuid(),
            "jornada_id": jornada_id,
            "equipo_local_id": eq_local_id,
            "equipo_visitante_id": eq_visitante_id,
            "fecha_real": fecha_real.isoformat() if fecha_real else None,
            "pabellon": f.get("pabellon") or None,
            "estado": estado,
            "fuente": "fmv",
            "external_id": fmv_id,
            "synced_at": now_iso,
        }
        if estado == "Jugado":
            row["sets_local"] = _int(f.get("sets_local"))
            row["sets_visitante"] = _int(f.get("sets_visitante"))

        partido_rows.append(row)

    print(f"  {len(partido_rows)} new partidos to insert")
    print(f"  {len(insc_rows)} new inscripciones to insert")

    # Write in batches of 500 to avoid request size limits
    BATCH = 500
    for i in range(0, len(partido_rows), BATCH):
        db.upsert_batch("partidos", partido_rows[i:i+BATCH], on_conflict="fuente,external_id")
    if insc_rows:
        db.upsert_batch("inscripciones_grupo", insc_rows, on_conflict="grupo_id,equipo_id")

    print("Done.")


if __name__ == "__main__":
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", "..", ".env.local"))
    run(SupabaseClient())
