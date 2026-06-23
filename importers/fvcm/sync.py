from __future__ import annotations
import os, re, sys, uuid
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.base import FederationImporter, SyncResult
from importers.shared.client import SupabaseClient
from importers.shared.models import (
    Club, Competicion, Equipo, EquipoAlias,
    Fase, Grupo, InscripcionGrupo, Jornada, Partido, Clasificacion,
)
from .config import GROUP_COMPETITIONS, FINAL_COMPETITIONS, SEASON
from .fetch import fetch_competition
from .parse_group import parse_calendar, parse_results
from .parse_final import parse_final_calendar, parse_final_results

FEDERATION_CODE = "FVCM"
FUENTE = "fvcm"


class FVCMImporter(FederationImporter):

    def __init__(self):
        self.db = SupabaseClient()
        self._federacion_id: uuid.UUID | None = None
        self._temporada_id:  uuid.UUID | None = None
        self._categoria_map: dict[tuple[str, str], uuid.UUID] = {}
        self._club_map:      dict[str, uuid.UUID] = {}
        self._equipo_map:    dict[str, uuid.UUID] = {}

    # ── Bootstrap ─────────────────────────────────────────────────────────────

    def _bootstrap(self) -> None:
        fed = self.db.get_federacion_by_codigo(FEDERATION_CODE)
        if not fed:
            raise RuntimeError(
                "FVCM row missing. Run migration 20260618000001_fvcm_federation_seed.sql first."
            )
        self._federacion_id = uuid.UUID(str(fed["id"]))

        temp = self.db.get_temporada_by_nombre(SEASON)
        if not temp:
            raise RuntimeError(f"Temporada '{SEASON}' not found in DB.")
        self._temporada_id = uuid.UUID(str(temp["id"]))

        cats = self.db.select_all("categorias", "id, nombre, genero")
        for c in cats:
            self._categoria_map[(c["nombre"], c["genero"])] = uuid.UUID(str(c["id"]))

    # ── Club / equipo helpers ─────────────────────────────────────────────────

    def _get_or_create_club(self, name: str) -> uuid.UUID:
        if name in self._club_map:
            return self._club_map[name]
        club = Club(federacion_id=self._federacion_id, nombre=name)
        row = self.db.upsert_club_by_name(club)
        cid = uuid.UUID(str(row["id"]))
        self._club_map[name] = cid
        return cid

    def _get_or_create_equipo(self, name: str) -> uuid.UUID:
        if name in self._equipo_map:
            return self._equipo_map[name]
        existing = self.db.resolve_equipo_alias(name, FUENTE)
        if existing:
            self._equipo_map[name] = existing
            return existing
        club_id = self._get_or_create_club(name)
        equipo = Equipo(
            club_id=club_id,
            temporada_id=self._temporada_id,
            nombre_comercial=name,
        )
        row = self.db.upsert_equipo(equipo)
        eid = uuid.UUID(str(row["id"]))
        self.db.upsert_equipo_alias(EquipoAlias(equipo_id=eid, alias=name, fuente=FUENTE))
        self._equipo_map[name] = eid
        return eid

    # ── Structural hierarchy upserts ─────────────────────────────────────────

    def _upsert_competicion(self, comp_id, name, tipo_com, cat_nombre, genero):
        cat_id = self._categoria_map.get((cat_nombre, genero))
        if not cat_id:
            raise ValueError(f"Categoria not found: ({cat_nombre}, {genero})")
        tipo_comp = "Liga" if tipo_com == 1 else "Torneo"
        comp = Competicion(
            federacion_id=self._federacion_id,
            temporada_id=self._temporada_id,
            categoria_id=cat_id,
            nombre=name,
            modalidad="Pista",
            tipo_competicion=tipo_comp,
            external_id=str(comp_id),
        )
        return uuid.UUID(str(self.db.upsert_competicion(comp)["id"]))

    def _upsert_fase(self, comp_uuid, comp_id, tipo_com):
        fase = Fase(
            competicion_id=comp_uuid,
            nombre="Fase Regular" if tipo_com == 1 else "Fase Final",
            orden=1,
            tipo_sistema="Liga" if tipo_com == 1 else "Eliminatoria",
            external_id=f"fvcm_{comp_id}_fase",
        )
        return uuid.UUID(str(self.db.upsert_fase(fase)["id"]))

    def _upsert_grupo(self, fase_uuid, comp_id):
        grupo = Grupo(
            fase_id=fase_uuid,
            nombre="Grupo Único",
            external_id=f"fvcm_{comp_id}_grupo",
        )
        return uuid.UUID(str(self.db.upsert_grupo(grupo)["id"]))

    def _get_or_create_jornada(self, round_name, comp_id, grupo_uuid, round_order):
        ext_id = f"fvcm_{comp_id}_{_slugify(round_name)}"
        if ext_id in self._jornada_map:
            return self._jornada_map[ext_id]
        if round_name not in round_order:
            round_order.append(round_name)
        numero = round_order.index(round_name) + 1
        jornada = Jornada(grupo_id=grupo_uuid, numero=numero, external_id=ext_id)
        jid = uuid.UUID(str(self.db.upsert_jornada(jornada)["id"]))
        self._jornada_map[ext_id] = jid
        return jid

    # ── Merge helpers ─────────────────────────────────────────────────────────

    @staticmethod
    def _merge(cal: list[dict], res: list[dict]) -> list[dict]:
        cal_index = {(m["round"], m["match_number"]): m for m in cal}
        result_keys = {(m["round"], m["match_number"]) for m in res}
        merged = []
        for rm in res:
            key = (rm["round"], rm["match_number"])
            cal_row = cal_index.get(key, {})
            merged.append({**rm,
                "match_date": cal_row.get("match_date"),
                "match_time": cal_row.get("match_time"),
                "venue":      cal_row.get("venue"),
            })
        for cm in cal:
            if (cm["round"], cm["match_number"]) not in result_keys:
                merged.append({**cm, "home_sets": None, "away_sets": None, "marcadores": []})
        return merged

    # ── Competition sync ──────────────────────────────────────────────────────

    def _sync_competition(self, comp_id, name, tipo_com, cat_nombre, genero):
        print(f"  [{comp_id}] {name}")
        self._jornada_map = {}
        round_order: list[str] = []

        comp_uuid  = self._upsert_competicion(comp_id, name, tipo_com, cat_nombre, genero)
        fase_uuid  = self._upsert_fase(comp_uuid, comp_id, tipo_com)
        grupo_uuid = self._upsert_grupo(fase_uuid, comp_id)

        cal_html = fetch_competition(comp_id, tipo_com, "c")
        res_html = fetch_competition(comp_id, tipo_com, "r")

        if tipo_com == 1:
            cal = parse_calendar(cal_html)
            standings, res = parse_results(res_html)
        else:
            final_res = parse_final_results(res_html)
            if final_res:
                cal = parse_final_calendar(cal_html)
                standings, res = [], final_res
            else:
                # Round-robin final phase: site uses group-phase HTML format
                cal = parse_calendar(cal_html)
                standings, res = parse_results(res_html)

        matches = self._merge(cal, res)
        inscripcion_ids: set[uuid.UUID] = set()

        for m in matches:
            jornada_uuid = self._get_or_create_jornada(
                m["round"], comp_id, grupo_uuid, round_order
            )
            home_id = self._get_or_create_equipo(m["home_team"]) if m.get("home_team") else None
            away_id = self._get_or_create_equipo(m["away_team"]) if m.get("away_team") else None
            for eid in (home_id, away_id):
                if eid:
                    inscripcion_ids.add(eid)

            fecha_real = None
            if m.get("match_date"):
                dt = datetime.combine(m["match_date"], m.get("match_time") or datetime.min.time())
                fecha_real = dt.replace(tzinfo=timezone.utc)

            played = m.get("home_sets") is not None
            partido = Partido(
                jornada_id=jornada_uuid,
                estado="Jugado" if played else "Programado",
                fuente=FUENTE,
                equipo_local_id=home_id,
                equipo_visitante_id=away_id,
                fecha_real=fecha_real,
                pabellon=m.get("venue"),
                external_id=f"fvcm_{comp_id}_{_slugify(m['round'])}_{m['match_number']}",
                synced_at=datetime.now(timezone.utc),
                sets_local=m.get("home_sets"),
                sets_visitante=m.get("away_sets"),
                marcadores=m.get("marcadores") or None,
            )
            self.db.upsert_partido(partido)

        for eq_id in inscripcion_ids:
            self.db.upsert_inscripcion(InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=eq_id))

        for s in standings:
            eq_id = self._get_or_create_equipo(s["team_name"])
            inscripcion_ids.add(eq_id)
            self.db.upsert_inscripcion(InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=eq_id))
            clas = Clasificacion(
                grupo_id=grupo_uuid,
                equipo_id=eq_id,
                posicion=s["position"],
                jugados=s["played"],
                ganados3=s["wins_3pts"],
                ganados2=s["wins_2pts"],
                ganados=s["wins_3pts"] + s["wins_2pts"],
                perdidos1=s["losses_1pt"],
                perdidos0=s["losses_0pts"],
                perdidos=s["losses_1pt"] + s["losses_0pts"],
                sets_favor=s["sets_for"],
                sets_contra=s["sets_against"],
                puntos_favor=s["points_for"],
                puntos_contra=s["points_against"],
                puntos=s["competition_points"],
                computed_at=datetime.now(timezone.utc),
            )
            self.db.upsert_clasificacion(clas)

        print(f"    -> {len(matches)} matches, {len(standings)} standings rows")
        return len(matches), len(standings)

    # ── Public interface ──────────────────────────────────────────────────────

    def sync_all(self) -> SyncResult:
        self._bootstrap()
        inserted = updated = errors = 0
        print("=== FVCM Group phase competitions ===")
        for comp_id, (name, cat, genero) in GROUP_COMPETITIONS.items():
            try:
                m, s = self._sync_competition(comp_id, name, 1, cat, genero)
                inserted += m; updated += s
            except Exception as e:
                print(f"  ERROR [{comp_id}]: {e}")
                errors += 1
        print("=== FVCM Final phase competitions ===")
        for comp_id, (name, cat, genero) in FINAL_COMPETITIONS.items():
            try:
                m, _ = self._sync_competition(comp_id, name, 2, cat, genero)
                inserted += m
            except Exception as e:
                print(f"  ERROR [{comp_id}]: {e}")
                errors += 1
        return SyncResult(inserted=inserted, updated=updated, errors=errors)

    # ── FederationImporter abstract method stubs ──────────────────────────────
    # FVCM scrapes calendar, results, and standings in a single pass per
    # competition, so all four tiers map to sync_all().

    def sync_temporada(self) -> SyncResult:
        return self.sync_all()

    def sync_calendario(self) -> SyncResult:
        return self.sync_all()

    def sync_resultados(self) -> SyncResult:
        return self.sync_all()

    def sync_clasificaciones(self) -> SyncResult:
        return self.sync_all()

    def sync_competition(self, comp_id: int, tipo_com: int) -> SyncResult:
        self._bootstrap()
        lookup = {
            **{k: (v[0], v[1], v[2]) for k, v in GROUP_COMPETITIONS.items()},
            **{k: (v[0], v[1], v[2]) for k, v in FINAL_COMPETITIONS.items()},
        }
        if comp_id not in lookup:
            raise ValueError(f"Unknown comp_id: {comp_id}")
        name, cat, genero = lookup[comp_id]
        m, s = self._sync_competition(comp_id, name, tipo_com, cat, genero)
        return SyncResult(inserted=m, updated=s, errors=0)


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


if __name__ == "__main__":
    import sys as _sys
    importer = FVCMImporter()
    if len(_sys.argv) >= 3:
        result = importer.sync_competition(int(_sys.argv[1]), int(_sys.argv[2]))
    else:
        result = importer.sync_all()
    print(result)
