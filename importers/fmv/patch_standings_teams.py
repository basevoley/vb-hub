"""Patch: create missing equipos/inscripciones/clasificaciones from fmv_standings.

The Phase 1 ETL only created equipos for teams that appeared in fmv_fixtures.
Teams that exist only in fmv_standings (groups with no played fixtures yet) were
silently skipped.  This script fills the gaps without re-running the full ETL.

Run from vb-hub/importers/:
    python -m fmv.patch_standings_teams
"""
from __future__ import annotations

import os
import re
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))


def _norm(s: str) -> str:
    """Strip leading/trailing whitespace and collapse internal runs of spaces."""
    return re.sub(r"  +", " ", (s or "").strip())

from importers.shared.client import SupabaseClient


def _new_uuid() -> str:
    return str(uuid.uuid4())


def run(db: SupabaseClient) -> None:
    print("=== Patch: standings-only teams ===")

    # ── 1. Rebuild fmv_club_id → canonical club_id ────────────────────────────
    # ETL stored aliases with fuente='fmv' and alias = fmv_clubs.nombre.
    # Also stored clubes.nombre = fmv_clubs.nombre.
    # The most direct mapping: fmv_clubs.fmv_id → fmv_clubs.nombre → club_alias → clubes.id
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
    print(f"  Resolved {len(fmv_club_to_canonical)}/{len(fmv_clubs)} fmv clubs -> canonical")

    # ── 2. Rebuild (canonical_club_id, nombre_comercial) → equipo_id ──────────
    existing_equipos = db.select_all("equipos", "id,club_id,nombre_comercial")
    equipo_map: dict[tuple[str, str], str] = {
        (e["club_id"], e["nombre_comercial"]): e["id"] for e in existing_equipos
    }
    print(f"  {len(equipo_map)} equipos already in canonical")

    # ── 3. Rebuild fmv_group external_id → canonical grupo_id ────────────────
    canonical_grupos = db.select_all("grupos", "id,external_id")
    fmv_group_to_canonical: dict[str, str] = {
        g["external_id"]: g["id"] for g in canonical_grupos if g.get("external_id")
    }

    # ── 4. Get temporada_id for new equipos (same as existing ones) ───────────
    sample_equipo = existing_equipos[0] if existing_equipos else None
    if sample_equipo:
        eq_full = db.fetch_one("equipos", {"id": sample_equipo["id"]})
        temporada_id = eq_full["temporada_id"] if eq_full else None
    else:
        temporada_id = None
    if not temporada_id:
        raise RuntimeError("Could not determine temporada_id from existing equipos")
    print(f"  Using temporada_id={temporada_id}")

    # ── 5. Process all fmv_standings rows ─────────────────────────────────────
    standings = db.select_all("fmv_standings", "*")
    print(f"  {len(standings)} fmv_standings rows to process")

    new_equipos: list[dict] = []
    new_aliases: list[dict] = []
    inscripciones: list[dict] = []
    clasificaciones: list[dict] = []

    from datetime import datetime, timezone
    now_iso = datetime.now(timezone.utc).isoformat()

    # Track which (grupo_id, equipo_id) we're about to write (avoid dups within batch)
    seen_inscripciones: set[tuple[str, str]] = set()

    for s in standings:
        fmv_group_id = s.get("group_id", "")
        fmv_club_id = str(s.get("club_id", ""))
        nombre = _norm(s.get("nombre") or "")

        grupo_id = fmv_group_to_canonical.get(fmv_group_id)
        canonical_club_id = fmv_club_to_canonical.get(fmv_club_id)

        if not grupo_id or not canonical_club_id or not nombre:
            continue

        # Get or create equipo
        key = (canonical_club_id, nombre)
        equipo_id = equipo_map.get(key)
        if not equipo_id:
            equipo_id = _new_uuid()
            equipo_map[key] = equipo_id
            new_equipos.append({
                "id": equipo_id,
                "club_id": canonical_club_id,
                "temporada_id": temporada_id,
                "nombre_comercial": nombre,
            })
            new_aliases.append({
                "id": _new_uuid(),
                "equipo_id": equipo_id,
                "alias": nombre,
                "fuente": "fmv",
            })

        # Inscripcion
        insc_key = (grupo_id, equipo_id)
        if insc_key not in seen_inscripciones:
            seen_inscripciones.add(insc_key)
            inscripciones.append({
                "id": _new_uuid(),
                "grupo_id": grupo_id,
                "equipo_id": equipo_id,
            })

        # Clasificacion
        clasificaciones.append({
            "id": _new_uuid(),
            "grupo_id": grupo_id,
            "equipo_id": equipo_id,
            "posicion": int(s.get("posicion") or 0),
            "puntos": int(s.get("puntos") or 0),
            "jugados": int(s.get("jugados") or 0),
            "ganados": int(s.get("ganados") or 0),
            "ganados3": int(s.get("ganados3") or 0),
            "ganados2": int(s.get("ganados2") or 0),
            "perdidos": int(s.get("perdidos") or 0),
            "perdidos1": int(s.get("perdidos1") or 0),
            "perdidos0": int(s.get("perdidos0") or 0),
            "sets_favor": int(s.get("sets_a_favor") or 0),
            "sets_contra": int(s.get("sets_en_contra") or 0),
            "puntos_favor": int(s.get("puntos_a_favor") or 0),
            "puntos_contra": int(s.get("puntos_en_contra") or 0),
            "computed_at": now_iso,
        })

    # ── 6. Write ───────────────────────────────────────────────────────────────
    if new_equipos:
        db.upsert_batch("equipos", new_equipos, on_conflict="id")
        db.upsert_batch("equipo_alias", new_aliases, on_conflict="alias,fuente")
        print(f"  Created {len(new_equipos)} new equipos")
    else:
        print("  No new equipos needed")

    if inscripciones:
        db.upsert_batch("inscripciones_grupo", inscripciones, on_conflict="grupo_id,equipo_id")
        print(f"  Upserted {len(inscripciones)} inscripciones_grupo")

    if clasificaciones:
        db.upsert_batch("clasificaciones", clasificaciones, on_conflict="grupo_id,equipo_id")
        print(f"  Upserted {len(clasificaciones)} clasificaciones")

    print("Done.")


if __name__ == "__main__":
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", "..", ".env.local"))
    run(SupabaseClient())
