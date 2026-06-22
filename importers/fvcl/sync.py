"""FVCL importer: scrapes fvcl.es (Clupik/Leverade), writes canonical tables.

Four sync tiers:

    sync_temporada()        — full season bootstrap (once per season)
    sync_calendario()       — upcoming fixtures refresh (weekly)
    sync_resultados()       — score updates for matches in ±24h window (hourly)
    sync_clasificaciones()  — standings refresh for recently active groups (after resultados)

CLI usage (run from vb-hub/importers/):
    TEMPORADA='2025/2026' python -m fvcl.sync temporada
    python -m fvcl.sync calendario
    python -m fvcl.sync resultados
    python -m fvcl.sync clasificaciones
"""

from __future__ import annotations

import os
import sys
import uuid
from dataclasses import asdict as _asdict
from datetime import date, datetime, timedelta, timezone

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.base import FederationImporter, SyncResult
from importers.shared.client import SupabaseClient
from importers.shared.models import (
    Clasificacion,
    Club,
    ClubAlias,
    Competicion,
    Equipo,
    EquipoAlias,
    Fase,
    Grupo,
    InscripcionGrupo,
    Jornada,
    Partido,
)
from importers.shared.normalizer import ClubNormalizer

from .config import (
    SEASON,
    infer_categoria_from_group_label,
    infer_genero_from_group_label,
    infer_tipo_competicion,
    normalise_categoria,
)
from .fetch import (
    fetch_group_calendar,
    fetch_group_standings,
    fetch_tournament_ranking_index,
    fetch_tournaments_page,
)
from .parse import parse_calendar, parse_group_ids, parse_standings, parse_tournaments_listing

_KNOCKOUT_KEYWORDS = {"play-off", "playoff", "final", "semifinal", "cuartos", "eliminatoria"}


def _lookslike_knockout(label: str) -> bool:
    return any(kw in label.lower() for kw in _KNOCKOUT_KEYWORDS)


def _phase_key(group_label: str) -> str:
    """Map a group label to its phase name.

    Groups whose label looks like a knockout stage share a "Fase Final" phase.
    All others share "Fase Regular".  This means multiple regular-season groups
    ("Grupo Norte", "Grupo Sur") correctly land in the same fase, and playoff
    groups land in a separate one.
    """
    return "Fase Final" if _lookslike_knockout(group_label) else "Fase Regular"

FEDERATION_CODE = "FVCL"
FUENTE = "fvcl"


class FVCLImporter(FederationImporter):

    def __init__(self, db: SupabaseClient, temporada_nombre: str | None = None) -> None:
        self.db = db
        self._normalizer = ClubNormalizer(db)
        self._temporada_nombre = temporada_nombre or os.environ.get("TEMPORADA") or SEASON

        self._federacion_id: uuid.UUID | None = None
        self._temporada_id: uuid.UUID | None = None
        self._categoria_map: dict[tuple[str, str], uuid.UUID] = {}

        # In-process caches — keyed by FVCL numeric IDs
        self._club_map:    dict[int, uuid.UUID] = {}   # fvcl team_id → clubes.id
        self._equipo_map:  dict[int, uuid.UUID] = {}   # fvcl team_id → equipos.id
        self._grupo_map:   dict[int, uuid.UUID] = {}   # fvcl GID → grupos.id
        self._jornada_map: dict[str, uuid.UUID] = {}   # external_id → jornadas.id
        # jornada_uuid → grupo_uuid (reverse lookup for inscripciones)
        self._jornada_grupo_map: dict[uuid.UUID, uuid.UUID] = {}

    # ── Bootstrap ─────────────────────────────────────────────────────────────

    def _bootstrap(self) -> None:
        fed = self.db.get_federacion_by_codigo(FEDERATION_CODE)
        if not fed:
            raise RuntimeError(
                "FVCL row missing. Run migration 20260619000001_fvcl_federation_seed.sql first."
            )
        self._federacion_id = uuid.UUID(str(fed["id"]))

        temp = self.db.get_temporada_by_nombre(self._temporada_nombre)
        if not temp:
            raise RuntimeError(f"Temporada '{self._temporada_nombre}' not found in DB.")
        self._temporada_id = uuid.UUID(str(temp["id"]))

        cats = self.db.select_all("categorias", "id, nombre, genero")
        self._categoria_map = {
            (c["nombre"], c["genero"]): uuid.UUID(str(c["id"])) for c in cats
        }

    # ── Map warm-up ───────────────────────────────────────────────────────────

    def _ensure_maps_loaded(self) -> None:
        """Warm caches from DB so Tiers 2–4 can run standalone."""
        if self._grupo_map:
            return

        grupo_rows = self.db._fetch_all("grupos", "id, external_id")
        for r in grupo_rows:
            ext = r.get("external_id") or ""
            if ext.startswith("fvcl_gid_"):
                gid = int(ext.removeprefix("fvcl_gid_"))
                self._grupo_map[gid] = uuid.UUID(str(r["id"]))

        jornada_rows = self.db._fetch_all("jornadas", "id, external_id, grupo_id")
        for r in jornada_rows:
            ext = r.get("external_id") or ""
            if ext.startswith("fvcl_jornada_"):
                j_uuid = uuid.UUID(str(r["id"]))
                self._jornada_map[ext] = j_uuid
                self._jornada_grupo_map[j_uuid] = uuid.UUID(str(r["grupo_id"]))

        club_rows = self.db._fetch_all("clubes", "id, external_id")
        for r in club_rows:
            ext = r.get("external_id") or ""
            if ext.startswith("fvcl_team_"):
                tid = int(ext.removeprefix("fvcl_team_"))
                self._club_map[tid] = uuid.UUID(str(r["id"]))

    # ── Club / equipo helpers ─────────────────────────────────────────────────

    def _update_club_logo(self, club_id: uuid.UUID, logo_url: str) -> None:
        with self.db._conn.cursor() as cur:
            cur.execute(
                "UPDATE clubes SET logo_url_externo = %s WHERE id = %s AND logo_url_externo IS NULL",
                [logo_url, str(club_id)],
            )

    def _get_or_create_club(
        self, team_id: int | None, raw_name: str, logo_url: str | None = None
    ) -> uuid.UUID:
        if team_id and team_id in self._club_map:
            cid = self._club_map[team_id]
            if logo_url:
                self._update_club_logo(cid, logo_url)
            return cid

        # DB lookup via external_id
        if team_id:
            ext_id = f"fvcl_team_{team_id}"
            row = self.db._fetch_one("clubes", external_id=ext_id)
            if row:
                cid = uuid.UUID(str(row["id"]))
                self._club_map[team_id] = cid
                if logo_url:
                    self._update_club_logo(cid, logo_url)
                return cid

        # Fuzzy fallback via ClubNormalizer
        canonical_name = raw_name.title()
        try:
            cid = self._normalizer.resolve(raw_name, FUENTE)
            if team_id:
                self._club_map[team_id] = cid
            if logo_url:
                self._update_club_logo(cid, logo_url)
            return cid
        except ValueError:
            pass

        # Create new club
        club = Club(
            federacion_id=self._federacion_id,
            nombre=canonical_name,
            external_id=f"fvcl_team_{team_id}" if team_id else None,
            logo_url_externo=logo_url,
        )
        result = self.db.upsert_club_by_name(club)
        cid = uuid.UUID(str(result["id"]))
        # Store ALL-CAPS original as alias for future fuzzy resolution
        self.db.upsert_club_alias(ClubAlias(club_id=cid, alias=raw_name, fuente=FUENTE))
        self._normalizer.invalidate_cache()
        if team_id:
            self._club_map[team_id] = cid
        return cid

    def _get_or_create_equipo(
        self, team_id: int | None, raw_name: str, logo_url: str | None = None
    ) -> uuid.UUID:
        if team_id and team_id in self._equipo_map:
            return self._equipo_map[team_id]

        canonical_name = raw_name.title()

        existing = self.db.resolve_equipo_alias(raw_name, FUENTE)
        if existing:
            if team_id:
                self._equipo_map[team_id] = existing
            # Alias-resolution bypasses _get_or_create_club, so update logo directly
            if logo_url:
                club_row = self.db._fetch_one("equipos", id=str(existing))
                if club_row and club_row.get("club_id"):
                    self._update_club_logo(uuid.UUID(str(club_row["club_id"])), logo_url)
            return existing

        club_id = self._get_or_create_club(team_id, raw_name, logo_url)
        equipo = Equipo(
            club_id=club_id,
            temporada_id=self._temporada_id,
            nombre_comercial=canonical_name,
        )
        row = self.db.upsert_equipo(equipo)
        eid = uuid.UUID(str(row["id"]))
        self.db.upsert_equipo_alias(EquipoAlias(equipo_id=eid, alias=raw_name, fuente=FUENTE))
        if team_id:
            self._equipo_map[team_id] = eid
        return eid

    # ── Hierarchy upserts ────────────────────────────────────────────────────

    def _upsert_competicion(
        self,
        nombre: str,
        cat_nombre: str,
        genero: str,
        tipo_competicion: str = "Liga",
        tid: int | None = None,
        external_id_override: str | None = None,
    ) -> uuid.UUID:
        assert (tid is None) != (external_id_override is None), (
            "_upsert_competicion requires exactly one of tid or external_id_override"
        )
        cat_id = self._categoria_map.get((cat_nombre, genero))
        if not cat_id:
            raise ValueError(f"Categoria not found: ({cat_nombre}, {genero})")
        comp = Competicion(
            federacion_id=self._federacion_id,
            temporada_id=self._temporada_id,
            categoria_id=cat_id,
            nombre=nombre,
            modalidad="Pista",
            tipo_competicion=tipo_competicion,
            external_id=external_id_override if external_id_override else f"fvcl_tid_{tid}",
        )
        return uuid.UUID(str(self.db.upsert_competicion(comp)["id"]))

    def _upsert_fase(
        self,
        comp_uuid: uuid.UUID,
        nombre: str,
        orden: int,
        tid: int | None = None,
        external_id_override: str | None = None,
    ) -> uuid.UUID:
        assert tid is not None or external_id_override is not None, (
            "_upsert_fase requires tid or external_id_override"
        )
        tipo = "Eliminatoria" if _lookslike_knockout(nombre) else "Liga"
        fase = Fase(
            competicion_id=comp_uuid,
            nombre=nombre,
            orden=orden,
            tipo_sistema=tipo,
            external_id=external_id_override if external_id_override else f"fvcl_fase_{tid}_{orden}",
        )
        return uuid.UUID(str(self.db.upsert_fase(fase)["id"]))

    def _upsert_grupo(self, fase_uuid: uuid.UUID, gid: int, nombre: str) -> uuid.UUID:
        grupo = Grupo(
            fase_id=fase_uuid,
            nombre=nombre,
            external_id=f"fvcl_gid_{gid}",
        )
        result = self.db.upsert_grupo(grupo)
        g_uuid = uuid.UUID(str(result["id"]))
        self._grupo_map[gid] = g_uuid
        return g_uuid

    def _get_or_create_jornada(
        self,
        gid: int,
        grupo_uuid: uuid.UUID,
        numero: int,
        fecha_teorica: date | None,
    ) -> uuid.UUID:
        ext_id = f"fvcl_jornada_{gid}_{numero}"
        if ext_id in self._jornada_map:
            return self._jornada_map[ext_id]
        jornada = Jornada(
            grupo_id=grupo_uuid,
            numero=numero,
            fecha_teorica=fecha_teorica,
            external_id=ext_id,
        )
        row = self.db.upsert_jornada(jornada)
        j_uuid = uuid.UUID(str(row["id"]))
        self._jornada_map[ext_id] = j_uuid
        self._jornada_grupo_map[j_uuid] = grupo_uuid
        return j_uuid

    # ── Jornada number assignment ─────────────────────────────────────────────

    @staticmethod
    def _assign_jornada_numbers(
        matches: list[dict],
    ) -> tuple[dict[str, int], dict[str, date]]:
        """Group matches by ISO week, assign jornada numbers chronologically.

        Returns:
            week_key_to_numero: str(week_start_iso) → jornada_numero
            week_key_to_fecha:  str(week_start_iso) → fecha_teorica (Monday of week)
        """
        weeks_seen: list[date] = []
        for m in sorted(
            (m for m in matches if m.get("fecha_real")),
            key=lambda x: x["fecha_real"],  # type: ignore[arg-type]
        ):
            match_date = m["fecha_real"].date()
            week_start = match_date - timedelta(days=match_date.weekday())
            if week_start not in weeks_seen:
                weeks_seen.append(week_start)

        week_key_to_numero = {str(w): i + 1 for i, w in enumerate(weeks_seen)}
        week_key_to_fecha = {str(w): w for w in weeks_seen}
        return week_key_to_numero, week_key_to_fecha

    @staticmethod
    def _match_week_key(match: dict) -> str | None:
        if not match.get("fecha_real"):
            return None
        match_date = match["fecha_real"].date()
        week_start = match_date - timedelta(days=match_date.weekday())
        return str(week_start)

    # ── Partido upsert ───────────────────────────────────────────────────────

    def _upsert_partido(
        self,
        match: dict,
        jornada_uuid: uuid.UUID,
        *,
        scores_only: bool = False,
    ) -> None:
        mid = match.get("match_id")
        if not mid:
            return
        external_id = f"fvcl_match_{mid}"

        played = match.get("home_sets") is not None
        estado = "Jugado" if played else "Programado"

        if scores_only:
            # Only update score fields on the existing record
            if not played:
                return
            with self.db._conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE partidos
                       SET estado = %s,
                           sets_local = %s,
                           sets_visitante = %s,
                           marcadores = %s,
                           synced_at = %s
                     WHERE fuente = %s AND external_id = %s
                    """,
                    (
                        estado,
                        match["home_sets"],
                        match["away_sets"],
                        psycopg_jsonb(match.get("marcadores") or []),
                        datetime.now(timezone.utc),
                        FUENTE,
                        external_id,
                    ),
                )
            return

        home_eq = (
            self._get_or_create_equipo(match.get("home_tid"), match["home_name"])
            if match.get("home_name") else None
        )
        away_eq = (
            self._get_or_create_equipo(match.get("away_tid"), match["away_name"])
            if match.get("away_name") else None
        )

        partido = Partido(
            jornada_id=jornada_uuid,
            estado=estado,
            fuente=FUENTE,
            equipo_local_id=home_eq,
            equipo_visitante_id=away_eq,
            fecha_real=match.get("fecha_real"),
            pabellon=match.get("venue"),
            external_id=external_id,
            synced_at=datetime.now(timezone.utc),
            sets_local=match["home_sets"] if played else None,
            sets_visitante=match["away_sets"] if played else None,
            marcadores=match.get("marcadores") or None if played else None,
        )
        self.db.upsert_partido(partido)

        # Add inscripciones for both teams
        grupo_uuid = self._jornada_grupo_map.get(jornada_uuid)
        if grupo_uuid:
            for eq_uuid in (home_eq, away_eq):
                if eq_uuid:
                    self.db.upsert_inscripcion(InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=eq_uuid))

    # ── DB filter queries ─────────────────────────────────────────────────────

    @staticmethod
    def _tid_from_competicion_ext(ext: str) -> int:
        """Parse TID from either fvcl_tid_{TID} or fvcl_copa_tid_{TID}_gid_{GID}."""
        if ext.startswith("fvcl_copa_tid_"):
            return int(ext.removeprefix("fvcl_copa_tid_").split("_gid_")[0])
        return int(ext.removeprefix("fvcl_tid_"))

    def _future_grupo_gids(self) -> dict[int, tuple[int, uuid.UUID]]:
        """Return {GID: (TID, grupo_uuid)} for groups with future jornadas."""
        today = date.today().isoformat()
        sql = """
            SELECT g.external_id AS g_ext, c.external_id AS c_ext, g.id AS g_id
              FROM jornadas j
              JOIN grupos g ON g.id = j.grupo_id
              JOIN fases f ON f.id = g.fase_id
              JOIN competiciones c ON c.id = f.competicion_id
             WHERE j.fecha_teorica >= %s
               AND g.external_id LIKE 'fvcl_gid_%%'
               AND c.external_id LIKE 'fvcl%%'
             GROUP BY g.external_id, c.external_id, g.id
        """
        with self.db._conn.cursor() as cur:
            cur.execute(sql, [today])
            rows = cur.fetchall()
        result: dict[int, tuple[int, uuid.UUID]] = {}
        for r in rows:
            gid = int(r["g_ext"].removeprefix("fvcl_gid_"))
            tid = self._tid_from_competicion_ext(r["c_ext"])
            result[gid] = (tid, uuid.UUID(str(r["g_id"])))
        return result

    def _active_grupo_gids(self, window_hours: int = 24) -> dict[int, tuple[int, uuid.UUID]]:
        """Return {GID: (TID, grupo_uuid)} for groups with matches in ±window_hours."""
        now = datetime.now(timezone.utc)
        lo = (now - timedelta(hours=window_hours)).isoformat()
        hi = (now + timedelta(hours=window_hours)).isoformat()
        sql = """
            SELECT DISTINCT g.external_id AS g_ext, c.external_id AS c_ext, g.id AS g_id
              FROM partidos p
              JOIN jornadas j ON j.id = p.jornada_id
              JOIN grupos g ON g.id = j.grupo_id
              JOIN fases f ON f.id = g.fase_id
              JOIN competiciones c ON c.id = f.competicion_id
             WHERE p.fuente = 'fvcl'
               AND p.fecha_real BETWEEN %s AND %s
               AND g.external_id LIKE 'fvcl_gid_%%'
               AND c.external_id LIKE 'fvcl%%'
        """
        with self.db._conn.cursor() as cur:
            cur.execute(sql, [lo, hi])
            rows = cur.fetchall()
        result: dict[int, tuple[int, uuid.UUID]] = {}
        for r in rows:
            gid = int(r["g_ext"].removeprefix("fvcl_gid_"))
            tid = self._tid_from_competicion_ext(r["c_ext"])
            result[gid] = (tid, uuid.UUID(str(r["g_id"])))
        return result

    def _recently_active_grupo_gids(self, days: int = 7) -> dict[int, tuple[int, uuid.UUID]]:
        """Return {GID: (TID, grupo_uuid)} for groups with recent results."""
        now = datetime.now(timezone.utc)
        lo = (now - timedelta(days=days)).isoformat()
        hi = now.isoformat()
        sql = """
            SELECT DISTINCT g.external_id AS g_ext, c.external_id AS c_ext, g.id AS g_id
              FROM partidos p
              JOIN jornadas j ON j.id = p.jornada_id
              JOIN grupos g ON g.id = j.grupo_id
              JOIN fases f ON f.id = g.fase_id
              JOIN competiciones c ON c.id = f.competicion_id
             WHERE p.fuente = 'fvcl'
               AND p.fecha_real BETWEEN %s AND %s
               AND p.estado = 'Jugado'
               AND g.external_id LIKE 'fvcl_gid_%%'
               AND c.external_id LIKE 'fvcl%%'
        """
        with self.db._conn.cursor() as cur:
            cur.execute(sql, [lo, hi])
            rows = cur.fetchall()
        result: dict[int, tuple[int, uuid.UUID]] = {}
        for r in rows:
            gid = int(r["g_ext"].removeprefix("fvcl_gid_"))
            tid = self._tid_from_competicion_ext(r["c_ext"])
            result[gid] = (tid, uuid.UUID(str(r["g_id"])))
        return result

    def _fetch_played_partido_ids(self) -> set[str]:
        """Return external_ids of partidos already marked Jugado."""
        rows = self.db._fetch_all("partidos", "external_id, estado")
        return {
            r["external_id"]
            for r in rows
            if r.get("external_id")
            and r.get("estado") == "Jugado"
            and r["external_id"].startswith("fvcl_match_")
        }

    # ── Sync tiers ────────────────────────────────────────────────────────────

    def sync_temporada(self) -> SyncResult:
        """Full season bootstrap: hierarchy + fixtures + standings (~60–120 HTTP requests)."""
        self._bootstrap()
        result = SyncResult()

        with httpx.Client(verify=False) as session:
            tournaments = parse_tournaments_listing(fetch_tournaments_page(session))
            if not tournaments:
                print("No tournaments found on /es/tournaments listing", file=sys.stderr)
                return result

            for row in tournaments:
                tid: int = row["tid"]
                nombre: str = row["nombre"]
                print(f"  [{tid}] {nombre}")

                if row["categoria_raw"] is not None:
                    # ── Normal competition (single categoria) ──────────────────
                    cat_nombre = normalise_categoria(row["categoria_raw"])
                    if cat_nombre is None:
                        print(f"    SKIP unrecognised categoria '{row['categoria_raw']}'", file=sys.stderr)
                        continue
                    genero = row["genero"]
                    tipo = infer_tipo_competicion(nombre, row["categoria_raw"])
                    try:
                        comp_uuid = self._upsert_competicion(
                            nombre, cat_nombre, genero,
                            tipo_competicion=tipo, tid=tid,
                        )
                    except Exception as e:
                        print(f"    ERROR hierarchy: {e}", file=sys.stderr)
                        result.errors += 1
                        continue

                    try:
                        gid_labels = parse_group_ids(fetch_tournament_ranking_index(tid, session))
                    except Exception as e:
                        print(f"    ERROR fetching groups: {e}", file=sys.stderr)
                        result.errors += 1
                        continue

                    fase_cache: dict[str, uuid.UUID] = {}
                    for gid, label in gid_labels:
                        phase_key = _phase_key(label)
                        if phase_key not in fase_cache:
                            orden = len(fase_cache) + 1
                            try:
                                fase_uuid = self._upsert_fase(
                                    comp_uuid, phase_key, orden, tid=tid,
                                )
                                fase_cache[phase_key] = fase_uuid
                            except Exception as e:
                                print(f"    ERROR fase '{phase_key}': {e}", file=sys.stderr)
                                result.errors += 1
                                continue
                        fase_uuid = fase_cache[phase_key]
                        try:
                            grupo_uuid = self._upsert_grupo(fase_uuid, gid, label)
                            r = self._sync_group(tid, gid, grupo_uuid, session)
                            result.inserted += r.inserted
                            result.updated += r.updated
                            result.errors += r.errors
                        except Exception as e:
                            print(f"    ERROR group {gid} '{label}': {e}", file=sys.stderr)
                            result.errors += 1

                else:
                    # ── Copa (multi-categoria, one competicion per group) ───────
                    try:
                        gid_labels = parse_group_ids(fetch_tournament_ranking_index(tid, session))
                    except Exception as e:
                        print(f"    ERROR fetching Copa groups: {e}", file=sys.stderr)
                        result.errors += 1
                        continue

                    listing_genero = row["genero"] or None
                    for gid, label in gid_labels:
                        cat_nombre = infer_categoria_from_group_label(label)
                        if cat_nombre is None:
                            print(f"    SKIP Copa group '{label}': unrecognised categoria", file=sys.stderr)
                            continue
                        genero = listing_genero or infer_genero_from_group_label(label)
                        if genero is None:
                            print(f"    SKIP Copa group '{label}': unrecognised genero", file=sys.stderr)
                            continue

                        copa_ext = f"fvcl_copa_tid_{tid}_gid_{gid}"
                        fase_ext = f"fvcl_copa_fase_{gid}"
                        label_suffix = " ".join(label.strip().split()[1:])
                        comp_nombre = f"{nombre} — {cat_nombre} {genero} {label_suffix}"
                        try:
                            comp_uuid = self._upsert_competicion(
                                comp_nombre, cat_nombre, genero,
                                tipo_competicion="Torneo",
                                external_id_override=copa_ext,
                            )
                            fase_uuid = self._upsert_fase(
                                comp_uuid, "Fase Regular", 1,
                                external_id_override=fase_ext,
                            )
                            grupo_uuid = self._upsert_grupo(fase_uuid, gid, label)
                            r = self._sync_group(tid, gid, grupo_uuid, session)
                            result.inserted += r.inserted
                            result.updated += r.updated
                            result.errors += r.errors
                        except Exception as e:
                            print(f"    ERROR Copa group {gid} '{label}': {e}", file=sys.stderr)
                            result.errors += 1

        return result

    def _sync_group(
        self,
        tid: int,
        gid: int,
        grupo_uuid: uuid.UUID,
        session: httpx.Client,
    ) -> SyncResult:
        result = SyncResult()
        now = datetime.now(timezone.utc)

        standings = parse_standings(fetch_group_standings(tid, gid, session))
        calendar = parse_calendar(fetch_group_calendar(tid, gid, session))

        # Process standings first so team aliases exist before calendar tries
        # to resolve team names.  Build a name→team_id map from standings to
        # patch calendar matches (Clupik doesn't embed team IDs in calendar rows).
        name_to_tid: dict[str, int] = {}
        for s in standings:
            if not s.get("team_name"):
                continue
            try:
                eq_uuid = self._get_or_create_equipo(
                    s.get("team_id"), s["team_name"], s.get("logo_url")
                )
                self.db.upsert_inscripcion(InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=eq_uuid))
                clas = Clasificacion(
                    grupo_id=grupo_uuid,
                    equipo_id=eq_uuid,
                    posicion=s["position"],
                    puntos=s["puntos"],
                    jugados=s["jugados"],
                    ganados=s["ganados"],
                    ganados3=s["ganados3"],
                    ganados2=s["ganados2"],
                    perdidos=s["perdidos"],
                    perdidos1=s["perdidos1"],
                    perdidos0=s["perdidos0"],
                    sets_favor=s["sets_favor"],
                    sets_contra=s["sets_contra"],
                    puntos_favor=s["puntos_favor"],
                    puntos_contra=s["puntos_contra"],
                    computed_at=now,
                )
                self.db.upsert_clasificacion(clas)
                result.inserted += 1
                if s.get("team_id"):
                    name_to_tid[s["team_name"]] = s["team_id"]
            except Exception as e:
                print(f"      ERROR standings {s.get('team_name')}: {e}", file=sys.stderr)
                result.errors += 1

        week_to_num, week_to_fecha = self._assign_jornada_numbers(calendar)

        # Upsert partidos — patch missing team IDs using the standings name map
        for match in calendar:
            if match.get("home_tid") is None and match.get("home_name"):
                match["home_tid"] = name_to_tid.get(match["home_name"])
            if match.get("away_tid") is None and match.get("away_name"):
                match["away_tid"] = name_to_tid.get(match["away_name"])

            wk = self._match_week_key(match)
            numero = week_to_num.get(wk, 0) if wk else 0
            fecha_teorica = week_to_fecha.get(wk) if wk else None
            jornada_uuid = self._get_or_create_jornada(gid, grupo_uuid, numero, fecha_teorica)
            try:
                self._upsert_partido(match, jornada_uuid)
                result.inserted += 1
            except Exception as e:
                print(f"      ERROR partido match_id={match.get('match_id')}: {e}", file=sys.stderr)
                result.errors += 1

        print(f"    gid={gid}: {len(calendar)} matches, {len(standings)} standings")
        return result

    def sync_calendario(self) -> SyncResult:
        """Weekly: refresh fixtures for groups with upcoming jornadas."""
        self._bootstrap()
        self._ensure_maps_loaded()
        result = SyncResult()

        active = self._future_grupo_gids()
        played_ids = self._fetch_played_partido_ids()
        print(f"sync_calendario: {len(active)} active groups")

        with httpx.Client(verify=False) as session:
            for gid, (tid, grupo_uuid) in active.items():
                try:
                    calendar = parse_calendar(fetch_group_calendar(tid, gid, session))
                    week_to_num, week_to_fecha = self._assign_jornada_numbers(calendar)
                    for match in calendar:
                        mid = match.get("match_id")
                        if mid and f"fvcl_match_{mid}" in played_ids:
                            continue
                        wk = self._match_week_key(match)
                        numero = week_to_num.get(wk, 0) if wk else 0
                        fecha_teorica = week_to_fecha.get(wk) if wk else None
                        jornada_uuid = self._get_or_create_jornada(gid, grupo_uuid, numero, fecha_teorica)
                        self._upsert_partido(match, jornada_uuid)
                        result.inserted += 1
                except Exception as e:
                    print(f"  ERROR gid={gid}: {e}", file=sys.stderr)
                    result.errors += 1

        return result

    def sync_resultados(self) -> SyncResult:
        """Hourly: update scores for matches in ±24h window."""
        self._bootstrap()
        self._ensure_maps_loaded()
        result = SyncResult()

        active = self._active_grupo_gids(window_hours=24)
        if not active:
            return result
        print(f"sync_resultados: {len(active)} groups in window")

        with httpx.Client(verify=False) as session:
            for gid, (tid, _grupo_uuid) in active.items():
                try:
                    calendar = parse_calendar(fetch_group_calendar(tid, gid, session))
                    for match in calendar:
                        if match.get("home_sets") is None:
                            continue
                        self._upsert_partido(match, uuid.uuid4(), scores_only=True)
                        result.updated += 1
                except Exception as e:
                    print(f"  ERROR gid={gid}: {e}", file=sys.stderr)
                    result.errors += 1

        return result

    def sync_clasificaciones(self) -> SyncResult:
        """After resultados: refresh standings for recently active groups."""
        self._bootstrap()
        self._ensure_maps_loaded()
        result = SyncResult()
        now = datetime.now(timezone.utc)

        active = self._recently_active_grupo_gids(days=7)
        if not active:
            return result
        print(f"sync_clasificaciones: {len(active)} groups")

        with httpx.Client(verify=False) as session:
            for gid, (tid, grupo_uuid) in active.items():
                try:
                    standings = parse_standings(fetch_group_standings(tid, gid, session))
                    for s in standings:
                        if not s.get("team_name"):
                            continue
                        eq_uuid = self._get_or_create_equipo(
                            s.get("team_id"), s["team_name"], s.get("logo_url")
                        )
                        self.db.upsert_inscripcion(InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=eq_uuid))
                        clas = Clasificacion(
                            grupo_id=grupo_uuid,
                            equipo_id=eq_uuid,
                            posicion=s["position"],
                            puntos=s["puntos"],
                            jugados=s["jugados"],
                            ganados=s["ganados"],
                            ganados3=s["ganados3"],
                            ganados2=s["ganados2"],
                            perdidos=s["perdidos"],
                            perdidos1=s["perdidos1"],
                            perdidos0=s["perdidos0"],
                            sets_favor=s["sets_favor"],
                            sets_contra=s["sets_contra"],
                            puntos_favor=s["puntos_favor"],
                            puntos_contra=s["puntos_contra"],
                            computed_at=now,
                        )
                        self.db.upsert_clasificacion(clas)
                        result.inserted += 1
                except Exception as e:
                    print(f"  ERROR gid={gid}: {e}", file=sys.stderr)
                    result.errors += 1

        return result


# ── psycopg jsonb helper ───────────────────────────────────────────────────────

def psycopg_jsonb(value: object):
    import psycopg
    return psycopg.types.json.Jsonb(value)


# ── CLI entry point ────────────────────────────────────────────────────────────

_TIER_MAP = {
    "temporada":       "sync_temporada",
    "calendario":      "sync_calendario",
    "resultados":      "sync_resultados",
    "clasificaciones": "sync_clasificaciones",
}

if __name__ == "__main__":
    tier = sys.argv[1] if len(sys.argv) > 1 else "resultados"
    if tier not in _TIER_MAP:
        print(f"Unknown tier '{tier}'. Choose: {', '.join(_TIER_MAP)}", file=sys.stderr)
        sys.exit(1)

    db = SupabaseClient()
    importer = FVCLImporter(db)
    method = getattr(importer, _TIER_MAP[tier])
    result: SyncResult = method()
    print(f"tier={tier} {result}")
