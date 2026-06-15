"""Patch: insert missing jornadas and their partidos.

The original ETL paginated at 1000 rows, missing 789 fmv_jornadas and all
their fixtures.  This patch inserts the missing jornadas then re-runs the
partido patch for the newly added jornadas.

Run from vb-hub/importers/:
    python -m fmv.patch_jornadas
"""
from __future__ import annotations

import os
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.client import SupabaseClient


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _parse_date(raw):
    if not raw or not raw.strip():
        return None
    from datetime import datetime
    raw = raw.strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw, fmt).date()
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


def run(db: SupabaseClient) -> None:
    from datetime import datetime, timezone
    print("=== Patch: missing jornadas and partidos ===")

    # ── Rebuild grupo map: fmv_group external_id -> canonical grupo id ─────────
    canonical_grupos = db.select_all("grupos", "id,external_id")
    fmv_group_to_canonical: dict[str, str] = {
        g["external_id"]: g["id"] for g in canonical_grupos if g.get("external_id")
    }
    print(f"  {len(fmv_group_to_canonical)} grupos in canonical")

    # Existing canonical jornada external_ids
    existing_jornadas = db.select_all("jornadas", "id,grupo_id,external_id")
    existing_ext_ids = {j["external_id"] for j in existing_jornadas if j.get("external_id")}
    jornada_map: dict[str, str] = {
        j["external_id"]: j["id"] for j in existing_jornadas if j.get("external_id")
    }
    jornada_to_grupo: dict[str, str] = {j["id"]: j["grupo_id"] for j in existing_jornadas}
    print(f"  {len(existing_ext_ids)} jornadas already in canonical")

    # All fmv_jornadas (paginated correctly now)
    all_fmv_jornadas = db.select_all("fmv_jornadas", "fmv_id,group_id,numero,fecha")
    print(f"  {len(all_fmv_jornadas)} total fmv_jornadas")

    new_jornada_rows = []
    for j in all_fmv_jornadas:
        if j["fmv_id"] in existing_ext_ids:
            continue
        grupo_id = fmv_group_to_canonical.get(j["group_id"])
        if not grupo_id:
            continue
        jid = _new_uuid()
        jornada_map[j["fmv_id"]] = jid
        jornada_to_grupo[jid] = grupo_id
        new_jornada_rows.append({
            "id": jid,
            "grupo_id": grupo_id,
            "numero": _int(j.get("numero")),
            "fecha_teorica": _parse_date(j.get("fecha")) or None,
            "external_id": j["fmv_id"],
        })

    print(f"  {len(new_jornada_rows)} new jornadas to insert")
    if new_jornada_rows:
        db.upsert_batch("jornadas", new_jornada_rows, on_conflict="id")

    # ── Insert partidos for newly added jornadas ──────────────────────────────
    if not new_jornada_rows:
        print("  No new jornadas, nothing more to do.")
        return

    new_jornada_ext_ids = {r["external_id"] for r in new_jornada_rows}

    # Existing partidos to avoid duplicates
    existing_partido_ext = {
        r["external_id"] for r in db.select_all("partidos", "external_id") if r.get("external_id")
    }

    # Existing inscripciones
    existing_inscs = {
        (r["grupo_id"], r["equipo_id"])
        for r in db.select_all("inscripciones_grupo", "grupo_id,equipo_id")
    }

    # Rebuild equipo map
    fmv_clubs = db.select_all("fmv_clubs", "fmv_id,nombre")
    club_aliases = db.select_all("club_alias", "club_id,alias,fuente")
    alias_to_club: dict[str, str] = {
        a["alias"]: a["club_id"] for a in club_aliases if a["fuente"] == "fmv"
    }
    fmv_club_to_canonical: dict[str, str] = {}
    for c in fmv_clubs:
        cid = alias_to_club.get(c["nombre"])
        if cid:
            fmv_club_to_canonical[c["fmv_id"]] = cid

    existing_equipos = db.select_all("equipos", "id,club_id,nombre_comercial")
    equipo_map: dict[tuple[str, str], str] = {
        (e["club_id"], e["nombre_comercial"]): e["id"] for e in existing_equipos
    }

    now_iso = datetime.now(timezone.utc).isoformat()
    all_fixtures = db.select_all("fmv_fixtures")
    print(f"  Scanning {len(all_fixtures)} fixtures for new jornadas...")

    partido_rows = []
    new_inscripciones: set[tuple[str, str]] = set()
    insc_rows = []

    for f in all_fixtures:
        fmv_jornada_id = str(f.get("jornada_id", ""))
        if fmv_jornada_id not in new_jornada_ext_ids:
            continue
        if f.get("fmv_id") in existing_partido_ext:
            continue

        jornada_id = jornada_map.get(fmv_jornada_id)
        if not jornada_id:
            continue

        local_club_id = fmv_club_to_canonical.get(str(f.get("club_local_id", "")))
        visitante_club_id = fmv_club_to_canonical.get(str(f.get("club_visitante_id", "")))
        eq_local_id = equipo_map.get((local_club_id, f.get("equipo_local", ""))) if local_club_id else None
        eq_visitante_id = equipo_map.get((visitante_club_id, f.get("equipo_visitante", ""))) if visitante_club_id else None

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
        estado = "Aplazado" if es_aplazado else ("Jugado" if finalizado else "Programado")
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
            "external_id": f["fmv_id"],
            "synced_at": now_iso,
        }
        if estado == "Jugado":
            row["sets_local"] = _int(f.get("sets_local"))
            row["sets_visitante"] = _int(f.get("sets_visitante"))
        partido_rows.append(row)

    print(f"  {len(partido_rows)} new partidos to insert")
    print(f"  {len(insc_rows)} new inscripciones to insert")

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
