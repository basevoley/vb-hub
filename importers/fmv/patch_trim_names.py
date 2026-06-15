"""Patch: trim trailing/leading spaces from all name fields in canonical tables.

The fmv_clubs source data has trailing spaces in nombre (e.g. 'VP MADRID B NEGRO ').
This caused equipo aliases like 'VP MADRID B NEGRO ' to never match fixture names
like 'VP MADRID B NEGRO', leaving equipo_local_id/equipo_visitante_id NULL in partidos.

This patch:
1. Trims fmv_clubs.nombre in-place (source truth)
2. Trims club_alias.alias, clubes.nombre for fmv-sourced rows
3. Trims equipo_alias.alias, equipos.nombre_comercial
4. Creates missing equipos for fixture names that still don't resolve
5. Re-runs partido team resolution to fix NULL equipo IDs

Run from vb-hub/importers/:
    python -m fmv.patch_trim_names
"""
from __future__ import annotations

import os
import re
import sys
import uuid

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.client import SupabaseClient


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _norm(s: str) -> str:
    """Strip leading/trailing whitespace and collapse internal runs of spaces."""
    return re.sub(r'  +', ' ', (s or '').strip())


def run(db: SupabaseClient) -> None:
    from datetime import datetime, timezone
    print("=== Patch: trim names and fix NULL equipo IDs ===")

    # ── 0. Trim fmv_standings.nombre (source truth) ───────────────────────────
    standings_raw = db.select_all("fmv_standings", "group_id,club_id,nombre")
    dirty_standings = [(s['group_id'], s['club_id'], s['nombre'], _norm(s['nombre'])) for s in standings_raw if s['nombre'] != _norm(s['nombre'])]
    print(f"  fmv_standings with dirty nombre: {len(dirty_standings)}")
    for group_id, club_id, old, new in dirty_standings:
        db._db.table("fmv_standings").update({"nombre": new}).eq("group_id", group_id).eq("club_id", club_id).execute()

    # ── 1. Trim fmv_clubs.nombre ───────────────────────────────────────────────
    fmv_clubs_raw = db.select_all("fmv_clubs", "fmv_id,nombre")
    dirty_clubs = [(c['fmv_id'], c['nombre'], _norm(c['nombre'])) for c in fmv_clubs_raw if c['nombre'] != _norm(c['nombre'])]
    print(f"  fmv_clubs with dirty nombre: {len(dirty_clubs)}")
    for fmv_id, old, new in dirty_clubs:
        db._db.table("fmv_clubs").update({"nombre": new}).eq("fmv_id", fmv_id).execute()

    # ── 2. Trim club_alias.alias (fmv sourced) ────────────────────────────────
    aliases_raw = db.select_all("club_alias", "id,alias,fuente,club_id")
    dirty_aliases = [(a['id'], a['alias'], _norm(a['alias'])) for a in aliases_raw if a['fuente'] == 'fmv' and a['alias'] != _norm(a['alias'])]
    print(f"  club_alias with dirty alias: {len(dirty_aliases)}")
    for aid, old, new in dirty_aliases:
        # Use upsert on alias,fuente — need to update by id
        db._db.table("club_alias").update({"alias": new}).eq("id", aid).execute()

    # ── 3. Trim clubes.nombre ─────────────────────────────────────────────────
    clubes_raw = db.select_all("clubes", "id,nombre")
    dirty_clubes = [(c['id'], c['nombre'], _norm(c['nombre'])) for c in clubes_raw if c['nombre'] != _norm(c['nombre'])]
    print(f"  clubes with dirty nombre: {len(dirty_clubes)}")
    for cid, old, new in dirty_clubes:
        db._db.table("clubes").update({"nombre": new}).eq("id", cid).execute()

    # ── 4. Trim equipo_alias.alias ────────────────────────────────────────────
    eq_aliases_raw = db.select_all("equipo_alias", "id,alias,fuente,equipo_id")
    dirty_eq_aliases = [(a['id'], a['alias'], _norm(a['alias']), a['equipo_id']) for a in eq_aliases_raw if a['fuente'] == 'fmv' and a['alias'] != _norm(a['alias'])]
    print(f"  equipo_alias with dirty alias: {len(dirty_eq_aliases)}")
    # Build existing clean aliases to detect collisions
    clean_eq_alias_map: dict[str, str] = {a['alias']: a['equipo_id'] for a in eq_aliases_raw if a['fuente'] == 'fmv' and a['alias'] == _norm(a['alias'])}
    for aid, old, new, equipo_id in dirty_eq_aliases:
        if new in clean_eq_alias_map:
            # Clean version already exists — delete the dirty duplicate
            db._db.table("equipo_alias").delete().eq("id", aid).execute()
        else:
            db._db.table("equipo_alias").update({"alias": new}).eq("id", aid).execute()
            clean_eq_alias_map[new] = equipo_id

    # ── 5. Trim equipos.nombre_comercial ──────────────────────────────────────
    equipos_raw = db.select_all("equipos", "id,nombre_comercial,club_id")
    dirty_eq = [(e['id'], e['nombre_comercial'], _norm(e['nombre_comercial']), e['club_id']) for e in equipos_raw if e['nombre_comercial'] != _norm(e['nombre_comercial'])]
    print(f"  equipos with dirty nombre_comercial: {len(dirty_eq)}")
    # Build set of existing clean names to detect duplicate equipos
    clean_eq_names: set[tuple[str, str]] = {(_norm(e['nombre_comercial']), e['club_id']) for e in equipos_raw if e['nombre_comercial'] == _norm(e['nombre_comercial'])}
    for eid, old, new, club_id in dirty_eq:
        if (new, club_id) in clean_eq_names:
            # A clean equipo already exists — delete dirty duplicate (cascade FK should handle)
            db._db.table("equipos").delete().eq("id", eid).execute()
        else:
            db._db.table("equipos").update({"nombre_comercial": new}).eq("id", eid).execute()
            clean_eq_names.add((new, club_id))

    # ── 6. Rebuild lookup maps (post-trim) ────────────────────────────────────
    # fmv_club_id -> canonical club_id
    fmv_clubs_clean = db.select_all("fmv_clubs", "fmv_id,nombre")
    club_aliases_clean = db.select_all("club_alias", "club_id,alias,fuente")
    alias_to_club: dict[str, str] = {
        a["alias"]: a["club_id"] for a in club_aliases_clean if a["fuente"] == "fmv"
    }
    fmv_club_to_canonical: dict[str, str] = {}
    for c in fmv_clubs_clean:
        cid = alias_to_club.get(c["nombre"])
        if cid:
            fmv_club_to_canonical[c["fmv_id"]] = cid

    # (canonical_club_id, equipo_nombre_trimmed) -> equipo_id
    equipos_clean = db.select_all("equipos", "id,club_id,nombre_comercial")
    equipo_map: dict[tuple[str, str], str] = {
        (e["club_id"], _norm(e["nombre_comercial"])): e["id"] for e in equipos_clean
    }

    # Get temporada_id
    sample_eq = equipos_clean[0] if equipos_clean else None
    eq_full = db.fetch_one("equipos", {"id": sample_eq["id"]}) if sample_eq else None
    temporada_id = eq_full["temporada_id"] if eq_full else None
    if not temporada_id:
        raise RuntimeError("Could not determine temporada_id")

    # ── 7. Create missing equipos for fixture names not yet in equipo_alias ───
    fixtures = db.select_all("fmv_fixtures", "club_local_id,equipo_local,club_visitante_id,equipo_visitante")
    new_equipo_rows: list[dict] = []
    new_alias_rows: list[dict] = []

    for f in fixtures:
        for cl_k, eq_k in [("club_local_id", "equipo_local"), ("club_visitante_id", "equipo_visitante")]:
            raw_cid = str(f.get(cl_k, "") or "")
            raw_name = (f.get(eq_k) or "").strip()
            if not raw_cid or not raw_name:
                continue
            canonical_club_id = fmv_club_to_canonical.get(raw_cid)
            if not canonical_club_id:
                continue
            norm_name = _norm(raw_name)
            key = (canonical_club_id, norm_name)
            if key in equipo_map:
                continue
            # New equipo needed
            eid = _new_uuid()
            equipo_map[key] = eid
            new_equipo_rows.append({
                "id": eid,
                "club_id": canonical_club_id,
                "temporada_id": temporada_id,
                "nombre_comercial": norm_name,
            })
            new_alias_rows.append({
                "id": _new_uuid(),
                "equipo_id": eid,
                "alias": norm_name,
                "fuente": "fmv",
            })

    print(f"  Creating {len(new_equipo_rows)} missing equipos")
    if new_equipo_rows:
        db.upsert_batch("equipos", new_equipo_rows, on_conflict="id")
        db.upsert_batch("equipo_alias", new_alias_rows, on_conflict="alias,fuente")

    # ── 8. Fix NULL equipo IDs in partidos ────────────────────────────────────
    # jornada external_id -> canonical jornada id
    canon_jornadas = db.select_all("jornadas", "id,external_id")
    jornada_map: dict[str, str] = {j["external_id"]: j["id"] for j in canon_jornadas if j.get("external_id")}

    null_local = db._db.table("partidos").select("id,external_id,equipo_local_id,equipo_visitante_id").is_("equipo_local_id", "null").execute()
    null_visit = db._db.table("partidos").select("id,external_id,equipo_local_id,equipo_visitante_id").is_("equipo_visitante_id", "null").execute()

    # Combine all partidos with at least one NULL
    all_null_ids = {p["id"] for p in (null_local.data or [])} | {p["id"] for p in (null_visit.data or [])}
    # Build map: partido.external_id -> partido row
    null_partidos = {p["external_id"]: p for p in (null_local.data or [])}
    for p in (null_visit.data or []):
        null_partidos[p["external_id"]] = p

    print(f"  Partidos with NULL equipo IDs: {len(all_null_ids)}")

    # Build fixture lookup
    all_fixtures = {f["fmv_id"]: f for f in db.select_all("fmv_fixtures")}

    fixed = 0
    for ext_id, partido in null_partidos.items():
        fix = all_fixtures.get(ext_id)
        if not fix:
            continue

        local_cl = fmv_club_to_canonical.get(str(fix.get("club_local_id", "") or ""))
        vis_cl = fmv_club_to_canonical.get(str(fix.get("club_visitante_id", "") or ""))
        eq_local_name = _norm(fix.get("equipo_local") or "")
        eq_vis_name = _norm(fix.get("equipo_visitante") or "")

        update: dict = {}
        if partido["equipo_local_id"] is None and local_cl and eq_local_name:
            eid = equipo_map.get((local_cl, eq_local_name))
            if eid:
                update["equipo_local_id"] = eid
        if partido["equipo_visitante_id"] is None and vis_cl and eq_vis_name:
            eid = equipo_map.get((vis_cl, eq_vis_name))
            if eid:
                update["equipo_visitante_id"] = eid

        if update:
            db._db.table("partidos").update(update).eq("id", partido["id"]).execute()
            fixed += 1

    print(f"  Fixed equipo IDs in {fixed} partidos")

    # ── 9. Fix missing inscripciones for newly resolved teams ─────────────────
    # Rebuild jornada -> grupo map
    canon_jornadas_full = db.select_all("jornadas", "id,grupo_id,external_id")
    jornada_to_grupo = {j["id"]: j["grupo_id"] for j in canon_jornadas_full}
    jornada_ext_to_id = {j["external_id"]: j["id"] for j in canon_jornadas_full if j.get("external_id")}

    existing_inscs = {
        (r["grupo_id"], r["equipo_id"])
        for r in db.select_all("inscripciones_grupo", "grupo_id,equipo_id")
    }
    new_inscs: list[dict] = []
    seen_inscs: set[tuple[str, str]] = set()

    for fmv_id, fix in all_fixtures.items():
        jornada_id = jornada_ext_to_id.get(str(fix.get("jornada_id", "")))
        if not jornada_id:
            continue
        grupo_id = jornada_to_grupo.get(jornada_id)
        if not grupo_id:
            continue
        for cl_k, eq_k in [("club_local_id", "equipo_local"), ("club_visitante_id", "equipo_visitante")]:
            raw_cid = str(fix.get(cl_k, "") or "")
            raw_name = _norm(fix.get(eq_k) or "")
            if not raw_cid or not raw_name:
                continue
            canonical_club_id = fmv_club_to_canonical.get(raw_cid)
            if not canonical_club_id:
                continue
            eid = equipo_map.get((canonical_club_id, raw_name))
            if not eid:
                continue
            k = (grupo_id, eid)
            if k not in existing_inscs and k not in seen_inscs:
                seen_inscs.add(k)
                new_inscs.append({"id": _new_uuid(), "grupo_id": grupo_id, "equipo_id": eid})

    print(f"  New inscripciones from newly-resolved equipos: {len(new_inscs)}")
    if new_inscs:
        db.upsert_batch("inscripciones_grupo", new_inscs, on_conflict="grupo_id,equipo_id")

    print("Done.")


if __name__ == "__main__":
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", "..", ".env.local"))
    run(SupabaseClient())
