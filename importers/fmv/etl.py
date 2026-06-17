"""Phase 1 ETL: fmv_* Supabase tables → canonical tables.

No HTTP calls are made.  All data is read from the existing fmv_* tables in the
same Supabase project and written into the canonical schema.

Insertion order (respects FK dependencies):
  clubes          ← fmv_clubs
  club_alias      ← fmv_clubs.nombre (fuente='fmv')
  equipos         ← fmv_fixtures grouped by (club_id, temporada, nombre)
  equipo_alias    ← same commercial names
  competiciones   ← fmv_competitions + fmv_season_divisions (season_division = competicion)
  fases           ← fmv_phases
  grupos          ← fmv_groups
  jornadas        ← fmv_jornadas
  inscripciones   ← inferred from fmv_fixtures (unique teams per group)
  partidos        ← fmv_fixtures (scores where finalizado=true → estado='Jugado')
  clasificaciones ← fmv_standings

Run from vb-hub/importers/:
    python -m fmv.etl
"""

from __future__ import annotations

import os
import sys
import uuid
from collections import defaultdict
from datetime import datetime, timezone

# Allow running as a script from any working directory.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.client import SupabaseClient
from importers.shared.normalizer import ClubNormalizer
from importers.fmv.sync import _normalize_categoria, _modalidad_from_tipo, _is_torneo


# ── Helpers ───────────────────────────────────────────────────────────────────

def _int(value: object, default: int = 0) -> int:
    """Coerce a value that may be int, str, or None to int."""
    if value is None:
        return default
    try:
        return int(value)
    except (ValueError, TypeError):
        return default


def _norm(s: object) -> str:
    """Strip leading/trailing whitespace and collapse internal runs of spaces."""
    import re
    return re.sub(r"  +", " ", (str(s) if s else "").strip())


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _parse_fecha_hora(fecha: str, hora: str) -> datetime | None:
    """Combine fmv fecha + hora strings into a UTC-aware datetime, or None."""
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


def _parse_date(raw: str | None):
    """Return a date from a 'DD/MM/YYYY' or 'YYYY-MM-DD' string, or None."""
    if not raw or not raw.strip():
        return None
    raw = raw.strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw, fmt).date()
        except ValueError:
            continue
    return None


def _build_marcadores(f: dict) -> list[dict] | None:
    """Convert the per-set score columns on fmv_fixtures to marcadores jsonb."""
    # fmv_fixtures.set_scores is already jsonb when present — prefer it.
    if f.get("set_scores"):
        return f["set_scores"]

    sets = []
    for i in range(1, 6):
        local = f.get(f"puntos_local_juego_{i}")
        visitor = f.get(f"puntos_visitante_juego_{i}")
        # These per-set columns are NOT in fmv_fixtures as defined by the
        # migration — the table only has aggregate sets_local/sets_visitante.
        # They come from FmvPartido in the TypeScript layer, but are NOT stored
        # in fmv_fixtures.  Skip gracefully.
        if local is None and visitor is None:
            break
        sets.append({"set": i, "local": _int(local), "visitante": _int(visitor)})

    return sets if sets else None


# ── ETL class ─────────────────────────────────────────────────────────────────

class FmvEtl:
    """Reads fmv_* tables, writes canonical tables."""

    FUENTE = "fmv"

    def __init__(self, db: SupabaseClient) -> None:
        self.db = db
        self.normalizer = ClubNormalizer(db)
        # In-process caches: fmv_id → canonical uuid string
        self._club_map: dict[str, str] = {}        # fmv_clubs.fmv_id → clubes.id
        self._equipo_map: dict[tuple, str] = {}    # (club_id, temporada_id, nombre) → equipos.id
        self._comp_map: dict[str, str] = {}        # fmv_season_divisions.fmv_id → competiciones.id
        self._fase_map: dict[str, str] = {}        # fmv_phases.fmv_id → fases.id
        self._grupo_map: dict[str, str] = {}       # fmv_groups.fmv_id → grupos.id
        self._jornada_map: dict[str, str] = {}     # fmv_jornadas.fmv_id → jornadas.id

    # ── Orchestration ─────────────────────────────────────────────────────────

    def run(self) -> dict:
        print("=== FMV ETL: Phase 1 ===")
        stats: dict[str, int] = {}

        fmv_federacion_id = self._get_fmv_federacion_id()
        temporada_id = self._get_or_prompt_temporada_id()
        categoria_map = self._build_categoria_map()

        stats["clubes"] = self._etl_clubes(fmv_federacion_id)
        stats["equipos"] = self._etl_equipos(temporada_id)
        stats["competiciones"] = self._etl_competiciones(fmv_federacion_id, temporada_id, categoria_map)
        stats["fases"] = self._etl_fases()
        stats["grupos"] = self._etl_grupos()
        stats["jornadas"] = self._etl_jornadas()
        stats["inscripciones"] = self._etl_inscripciones()
        stats["partidos"] = self._etl_partidos(temporada_id)
        stats["clasificaciones"] = self._etl_clasificaciones()

        print(f"\nDone: {stats}")
        return stats

    # ── Pre-flight lookups ────────────────────────────────────────────────────

    def _get_fmv_federacion_id(self) -> str:
        row = self.db.fetch_one("federaciones", {"codigo": "FMV"})
        if not row:
            raise RuntimeError(
                "No row found in federaciones WHERE codigo='FMV'.  "
                "Run the Phase 0 seed before the ETL."
            )
        return row["id"]

    def _get_or_prompt_temporada_id(self) -> str:
        """Return the temporada id to use for all equipos/competiciones.

        Priority:
          1. TEMPORADA env var (exact nombre match)
          2. The temporada whose fecha_inicio..fecha_fin bracket contains today
          3. The most recent temporada whose fecha_inicio is in the past
        """
        rows = self.db.select_all("temporadas", "id,nombre,fecha_inicio,fecha_fin")
        if not rows:
            raise RuntimeError(
                "No rows in temporadas.  Seed the table first (Phase 0)."
            )
        target = os.environ.get("TEMPORADA")
        if target:
            for r in rows:
                if r["nombre"] == target:
                    print(f"Using temporada '{r['nombre']}' ({r['id']})")
                    return r["id"]
            raise RuntimeError(f"TEMPORADA='{target}' not found in temporadas table.")

        today = datetime.now(timezone.utc).date().isoformat()
        # 1. Find a temporada that contains today
        for r in rows:
            if (r.get("fecha_inicio") or "") <= today <= (r.get("fecha_fin") or ""):
                print(f"Using temporada '{r['nombre']}' ({r['id']}) — current season")
                return r["id"]
        # 2. Most recent past temporada
        past = [r for r in rows if (r.get("fecha_inicio") or "") <= today]
        if past:
            past.sort(key=lambda r: r.get("fecha_inicio") or "", reverse=True)
            t = past[0]
            print(f"Using temporada '{t['nombre']}' ({t['id']}) — most recent past season")
            return t["id"]
        # 3. Absolute fallback: earliest future temporada
        rows.sort(key=lambda r: r.get("fecha_inicio") or "")
        t = rows[0]
        print(f"Using temporada '{t['nombre']}' ({t['id']}) — fallback (no past season found)")
        return t["id"]

    # FMV uses different casing/naming for some age groups.
    _CATEGORIA_NORM: dict[str, str] = {
        "senior":   "Senior",
        "junior":   "Junior",
        "juvenil":  "Juvenil",
        "cadete":   "Cadete",
        "infantil": "Infantil",
        "alevin":   "Alevin",
        "benjamin": "Benjamin",
    }

    def _build_categoria_map(self) -> dict[str, str]:
        """Return {(nombre_canonical_lower, genero_lower): categoria_id}."""
        rows = self.db.select_all("categorias", "id,nombre,genero")
        mapping: dict[str, str] = {}
        for r in rows:
            key = (r["nombre"].strip().lower(), r["genero"].strip().lower())
            mapping[key] = r["id"]
        return mapping

    # ── ETL steps ─────────────────────────────────────────────────────────────

    def _etl_clubes(self, fmv_federacion_id: str) -> int:
        print("  etl_clubes …")
        fmv_clubs = self.db.select_all("fmv_clubs", "fmv_id,nombre")
        # club_profiles for logo + shirt colours
        profiles = {
            r["fmv_club_id"]: r
            for r in self.db.select_all(
                "club_profiles",
                "fmv_club_id,logo_url,home_shirt_color,away_shirt_color",
            )
        }

        club_rows = []
        alias_rows = []

        for c in fmv_clubs:
            cid = _new_uuid()
            self._club_map[c["fmv_id"]] = cid
            prof = profiles.get(c["fmv_id"], {})
            nombre = _norm(c["nombre"])
            club_rows.append({
                "id": cid,
                "federacion_id": fmv_federacion_id,
                "nombre": nombre,
                "logo_url_externo": prof.get("logo_url"),
            })
            alias_rows.append({
                "id": _new_uuid(),
                "club_id": cid,
                "alias": nombre,
                "fuente": self.FUENTE,
            })

        self.db.upsert_batch("clubes", club_rows, on_conflict="id")
        # club_alias has UNIQUE (alias, fuente)
        self.db.upsert_batch("club_alias", alias_rows, on_conflict="alias,fuente")
        # Reload normalizer now that aliases exist
        self.normalizer.invalidate_cache()
        print(f"    {len(club_rows)} clubs, {len(alias_rows)} aliases")
        return len(club_rows)

    def _etl_equipos(self, temporada_id: str) -> int:
        """Derive unique equipos from fmv_fixtures AND fmv_standings."""
        print("  etl_equipos …")
        fixtures = self.db.select_all(
            "fmv_fixtures",
            "club_local_id,equipo_local,club_visitante_id,equipo_visitante",
        )
        standings = self.db.select_all("fmv_standings", "club_id,nombre")
        profiles = {
            r["fmv_club_id"]: r
            for r in self.db.select_all(
                "club_profiles",
                "fmv_club_id,home_shirt_color,away_shirt_color",
            )
        }

        seen: set[tuple[str, str]] = set()
        equipo_rows = []
        alias_rows = []

        def _add(fmv_club_id: str | None, nombre: str, is_local: bool = False) -> None:
            nombre = _norm(nombre)
            if not nombre:
                return
            if fmv_club_id:
                canonical_club_id = self._club_map.get(fmv_club_id)
            else:
                canonical_club_id = self.normalizer.resolve(nombre, self.FUENTE)
            if not canonical_club_id:
                return
            key = (canonical_club_id, nombre)
            if key in seen:
                return
            seen.add(key)

            eid = _new_uuid()
            self._equipo_map[key] = eid
            prof = profiles.get(fmv_club_id or "", {})
            equipo_rows.append({
                "id": eid,
                "club_id": canonical_club_id,
                "temporada_id": temporada_id,
                "nombre_comercial": nombre,
                "color_local": prof.get("home_shirt_color") if is_local else None,
                "color_visitante": prof.get("away_shirt_color") if not is_local else None,
            })
            alias_rows.append({
                "id": _new_uuid(),
                "equipo_id": eid,
                "alias": nombre,
                "fuente": self.FUENTE,
            })

        for f in fixtures:
            _add(f.get("club_local_id"), f.get("equipo_local", ""), is_local=True)
            _add(f.get("club_visitante_id"), f.get("equipo_visitante", ""), is_local=False)

        # Also seed from standings so teams without fixtures get created
        for s in standings:
            _add(str(s.get("club_id", "") or ""), s.get("nombre") or "")

        self.db.upsert_batch("equipos", equipo_rows, on_conflict="id")
        self.db.upsert_batch("equipo_alias", alias_rows, on_conflict="alias,fuente")
        print(f"    {len(equipo_rows)} equipos, {len(alias_rows)} aliases")
        return len(equipo_rows)

    def _etl_competiciones(
        self,
        fmv_federacion_id: str,
        temporada_id: str,
        categoria_map: dict[str, str],
    ) -> int:
        """Map fmv_season_divisions (= one competicion per division) to competiciones.

        The spec says "season_divisions = competiciones" — each season_division
        row is a distinct competition entry (e.g. 'Cadete Femenino 1ª División').
        """
        print("  etl_competiciones …")
        season_divs = self.db.select_all(
            "fmv_season_divisions", "fmv_id,competition_id,nombre"
        )
        competitions = {
            r["fmv_id"]: r
            for r in self.db.select_all(
                "fmv_competitions", "fmv_id,nombre_comp,categoria,sexo,tipo_id"
            )
        }
        # Build tipo_id → tipo nombre map for modalidad/tipo_competicion derivation
        tipos = {
            r["fmv_id"]: r["nombre"]
            for r in self.db.select_all("fmv_competition_types", "fmv_id,nombre")
        }

        rows = []
        skipped = 0
        for sd in season_divs:
            comp = competitions.get(sd["competition_id"], {})
            nombre_comp = comp.get("nombre_comp", "")
            categoria_raw = comp.get("categoria", "").strip()
            sexo_raw = comp.get("sexo", "").strip().lower()

            # Map sexo field → canonical genero values
            genero = "Masculino"
            if sexo_raw in ("f", "fem", "femenino"):
                genero = "Femenino"
            elif "mix" in sexo_raw:
                genero = "Mixto"

            # Normalise FMV categoria name using the shared normaliser
            categoria_canon = _normalize_categoria(categoria_raw)
            if categoria_canon is None:
                print(
                    f"    [SKIP] no categoria match for {categoria_raw!r} "
                    f"sexo={sexo_raw!r} comp={nombre_comp!r}",
                    file=sys.stderr,
                )
                skipped += 1
                continue
            cat_id = categoria_map.get((categoria_canon.lower(), genero.lower()))

            tipo_nombre = tipos.get(comp.get("tipo_id", ""), "")
            modalidad = _modalidad_from_tipo(tipo_nombre)
            tipo_competicion = "Torneo" if _is_torneo(tipo_nombre) else "Liga"

            comp_nombre = f"{nombre_comp} {sd['nombre']}".strip()
            cid = _new_uuid()
            self._comp_map[sd["fmv_id"]] = cid
            rows.append({
                "id": cid,
                "federacion_id": fmv_federacion_id,
                "temporada_id": temporada_id,
                "categoria_id": cat_id,
                "nombre": comp_nombre,
                "modalidad": modalidad,
                "tipo_competicion": tipo_competicion,
                "external_id": sd["fmv_id"],
            })
        if skipped:
            print(f"    [WARN] {skipped} competiciones skipped (unresolved category)", file=sys.stderr)

        self.db.upsert_batch(
            "competiciones", rows, on_conflict="federacion_id,temporada_id,external_id"
        )
        print(f"    {len(rows)} competiciones")
        return len(rows)

    def _etl_fases(self) -> int:
        print("  etl_fases …")
        phases = self.db.select_all("fmv_phases", "fmv_id,season_division_id,nombre")
        rows = []
        for i, p in enumerate(phases):
            comp_id = self._comp_map.get(p["season_division_id"])
            if not comp_id:
                continue  # parent not mapped
            fid = _new_uuid()
            self._fase_map[p["fmv_id"]] = fid
            # FMV phases don't carry a tipo_sistema field — default to 'Liga'.
            # 'Eliminatoria' would need to be inferred from the nombre (e.g. 'Play-Off').
            tipo = "Eliminatoria" if _lookslike_knockout(p["nombre"]) else "Liga"
            rows.append({
                "id": fid,
                "competicion_id": comp_id,
                "nombre": p["nombre"],
                "orden": i,
                "tipo_sistema": tipo,
                "external_id": p["fmv_id"],
            })

        self.db.upsert_batch("fases", rows, on_conflict="id")
        print(f"    {len(rows)} fases")
        return len(rows)

    def _etl_grupos(self) -> int:
        print("  etl_grupos …")
        groups = self.db.select_all("fmv_groups", "fmv_id,phase_id,nombre")
        rows = []
        for g in groups:
            fase_id = self._fase_map.get(g["phase_id"])
            if not fase_id:
                continue
            gid = _new_uuid()
            self._grupo_map[g["fmv_id"]] = gid
            rows.append({
                "id": gid,
                "fase_id": fase_id,
                "nombre": g["nombre"],
                "external_id": g["fmv_id"],
            })

        self.db.upsert_batch("grupos", rows, on_conflict="id")
        print(f"    {len(rows)} grupos")
        return len(rows)

    def _etl_jornadas(self) -> int:
        print("  etl_jornadas …")
        jornadas = self.db.select_all("fmv_jornadas", "fmv_id,group_id,numero,fecha")
        rows = []
        for j in jornadas:
            grupo_id = self._grupo_map.get(j["group_id"])
            if not grupo_id:
                continue
            jid = _new_uuid()
            self._jornada_map[j["fmv_id"]] = jid
            rows.append({
                "id": jid,
                "grupo_id": grupo_id,
                "numero": _int(j["numero"]),
                "fecha_teorica": _parse_date(j.get("fecha")) or None,
                "external_id": j["fmv_id"],
            })

        self.db.upsert_batch("jornadas", rows, on_conflict="id")
        print(f"    {len(rows)} jornadas")
        return len(rows)

    def _etl_inscripciones(self) -> int:
        """Build inscripciones_grupo from fixtures AND standings."""
        print("  etl_inscripciones …")
        fixtures = self.db.select_all(
            "fmv_fixtures",
            "jornada_id,club_local_id,equipo_local,club_visitante_id,equipo_visitante",
        )
        # Need jornada -> grupo mapping
        fmv_jornadas = self.db.select_all("fmv_jornadas", "fmv_id,group_id")
        jornada_to_group: dict[str, str] = {j["fmv_id"]: j["group_id"] for j in fmv_jornadas}

        standings = self.db.select_all("fmv_standings", "group_id,club_id,nombre")

        seen: set[tuple[str, str]] = set()
        rows = []

        def _add_team(fmv_group_id: str, fmv_club_id: str | None, nombre: str) -> None:
            nombre = _norm(nombre)
            grupo_id = self._grupo_map.get(fmv_group_id)
            if not grupo_id or not nombre:
                return
            if fmv_club_id:
                canonical_club_id = self._club_map.get(fmv_club_id)
            else:
                canonical_club_id = self.normalizer.resolve(nombre, self.FUENTE)
            if not canonical_club_id:
                return
            equipo_id = self._equipo_map.get((canonical_club_id, nombre))
            if not equipo_id:
                return
            key = (grupo_id, equipo_id)
            if key in seen:
                return
            seen.add(key)
            rows.append({"id": _new_uuid(), "grupo_id": grupo_id, "equipo_id": equipo_id})

        for f in fixtures:
            fmv_group_id = jornada_to_group.get(str(f.get("jornada_id", "")))
            if not fmv_group_id:
                continue
            _add_team(fmv_group_id, f.get("club_local_id"), f.get("equipo_local") or "")
            _add_team(fmv_group_id, f.get("club_visitante_id"), f.get("equipo_visitante") or "")

        # Also add from standings (covers groups with no played fixtures yet)
        for s in standings:
            _add_team(s.get("group_id", ""), str(s.get("club_id", "") or ""), s.get("nombre") or "")

        self.db.upsert_batch("inscripciones_grupo", rows, on_conflict="grupo_id,equipo_id")
        print(f"    {len(rows)} inscripciones_grupo")
        return len(rows)

    def _etl_partidos(self, temporada_id: str) -> int:
        print("  etl_partidos …")
        fixtures = self.db.select_all("fmv_fixtures")

        rows = []
        for f in fixtures:
            jornada_id = self._jornada_map.get(str(f.get("jornada_id") or ""))
            if not jornada_id:
                continue

            # Resolve teams
            local_club_id = self._club_map.get(f.get("club_local_id", ""))
            visitante_club_id = self._club_map.get(f.get("club_visitante_id", ""))
            eq_local_id = self._equipo_map.get((local_club_id, _norm(f.get("equipo_local") or ""))) if local_club_id else None
            eq_visitante_id = self._equipo_map.get((visitante_club_id, _norm(f.get("equipo_visitante") or ""))) if visitante_club_id else None

            es_aplazado = bool(f.get("es_aplazado", False))
            finalizado = bool(f.get("finalizado", False))
            if es_aplazado:
                estado = "Aplazado"
            elif finalizado:
                estado = "Jugado"
            else:
                estado = "Programado"

            fecha_real = _parse_fecha_hora(f.get("fecha", ""), f.get("hora", ""))

            marcadores = _build_marcadores(f)

            row: dict = {
                "id": _new_uuid(),
                "jornada_id": jornada_id,
                "equipo_local_id": eq_local_id,
                "equipo_visitante_id": eq_visitante_id,
                "fecha_real": fecha_real.isoformat() if fecha_real else None,
                "pabellon": f.get("pabellon") or None,
                "estado": estado,
                "fuente": self.FUENTE,
                "external_id": f["fmv_id"],
                "synced_at": datetime.now(timezone.utc).isoformat(),
            }
            if estado == "Jugado":
                row["sets_local"] = _int(f.get("sets_local"))
                row["sets_visitante"] = _int(f.get("sets_visitante"))
                if marcadores:
                    row["marcadores"] = marcadores

            rows.append(row)

        self.db.upsert_batch("partidos", rows, on_conflict="fuente,external_id")
        print(f"    {len(rows)} partidos")
        return len(rows)

    def _etl_clasificaciones(self) -> int:
        print("  etl_clasificaciones …")
        standings = self.db.select_all("fmv_standings")
        rows = []
        now_iso = datetime.now(timezone.utc).isoformat()

        for s in standings:
            grupo_id = self._grupo_map.get(s.get("group_id", ""))
            club_id = self._club_map.get(s.get("club_id", ""))
            if not grupo_id or not club_id:
                continue

            # fmv_standings uses equipo_id (a team identifier string) and nombre
            nombre = _norm(s.get("nombre") or "")
            equipo_id = self._equipo_map.get((club_id, nombre))
            if not equipo_id:
                continue  # team not resolved — skip

            rows.append({
                "id": _new_uuid(),
                "grupo_id": grupo_id,
                "equipo_id": equipo_id,
                "posicion": _int(s.get("posicion")),
                "puntos": _int(s.get("puntos")),
                "jugados": _int(s.get("jugados")),
                "ganados": _int(s.get("ganados")),
                "ganados3": _int(s.get("ganados3")),
                "ganados2": _int(s.get("ganados2")),
                "perdidos": _int(s.get("perdidos")),
                "perdidos1": _int(s.get("perdidos1")),
                "perdidos0": _int(s.get("perdidos0")),
                "sets_favor": _int(s.get("sets_a_favor")),
                "sets_contra": _int(s.get("sets_en_contra")),
                "puntos_favor": _int(s.get("puntos_a_favor")),
                "puntos_contra": _int(s.get("puntos_en_contra")),
                "computed_at": now_iso,
            })

        self.db.upsert_batch("clasificaciones", rows, on_conflict="grupo_id,equipo_id")
        print(f"    {len(rows)} clasificaciones")
        return len(rows)


# ── Utility ───────────────────────────────────────────────────────────────────

_KNOCKOUT_KEYWORDS = {"play-off", "playoff", "final", "semifinal", "cuartos", "eliminatoria"}


def _lookslike_knockout(nombre: str) -> bool:
    return any(kw in nombre.lower() for kw in _KNOCKOUT_KEYWORDS)


# ── Entry point ───────────────────────────────────────────────────────────────

def run_etl(db: SupabaseClient) -> dict:
    return FmvEtl(db).run()


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv(
        dotenv_path=os.path.join(
            os.path.dirname(__file__), "..", "..", ".env.local"
        )
    )
    result = run_etl(SupabaseClient())
    print(result)
