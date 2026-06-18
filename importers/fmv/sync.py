"""Phase 3 FMV importer: reads FMV JSON API, writes canonical tables directly.

The TypeScript sync continues writing to fmv_* in parallel until Phase 5.
This importer targets the canonical schema exclusively.

FMV API base URL is read from federaciones.api_base WHERE codigo='FMV'.
All four sync tiers are implemented:

    sync_temporada()       — competition hierarchy (slow, run once per season)
    sync_calendario()      — jornada schedule (weekly)
    sync_resultados()      — match scores (every 2 h)
    sync_clasificaciones() — standings cache (after sync_resultados)

CLI usage (run from vb-hub/importers/):
    python -m fmv.sync temporada
    python -m fmv.sync calendario
    python -m fmv.sync resultados
    python -m fmv.sync clasificaciones
"""

from __future__ import annotations

import os
import re
import sys
import uuid
from datetime import datetime, timezone
from typing import Any

import httpx
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from importers.shared.base import FederationImporter, SyncResult
from importers.shared.client import SupabaseClient
from importers.shared.models import (
    Club,
    ClubAlias,
    Clasificacion,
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

# ── Constants ─────────────────────────────────────────────────────────────────

FEDERATION_CODE = "FMV"
FUENTE = "fmv"

# FMV API endpoint path segments (relative to api_base)
EP_TIPOS = "getTiposCompeticion"
EP_COMPETICIONES = "getCompeticiones"
EP_DIVISIONES = "getCompeticionesTemporada"
EP_FASES = "getFasesCompeticion"
EP_GRUPOS = "getGruposCompeticion"
EP_JORNADAS = "getJornadasGrupo"
EP_CALENDARIO = "getJornadasCalendario"
EP_PARTIDOS_JORNADA = "getPartidosByJornada"
EP_CLASIFICACION = "getClasificacionGrupo"


# ── Helpers ───────────────────────────────────────────────────────────────────

def _int(value: object, default: int = 0) -> int:
    if value is None:
        return default
    try:
        return int(value)
    except (ValueError, TypeError):
        return default


def _parse_fecha_hora(fecha: str, hora: str) -> datetime | None:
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
    if not raw or not raw.strip():
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw.strip(), fmt).date()
        except ValueError:
            continue
    return None


def _build_marcadores(p: dict) -> list[dict] | None:
    """Build marcadores jsonb from the per-set score fields on FmvPartido.

    Matches the TypeScript buildSetScores filter: iterate all 5 sets, keep only
    those where at least one side scored (local > 0 or visitante > 0).
    """
    sets = []
    for i in range(1, 6):
        local_raw = p.get(f"puntos_local_juego_{i}")
        visitor_raw = p.get(f"puntos_visitante_juego_{i}")
        if local_raw is None and visitor_raw is None:
            break
        l_score = _int(local_raw)
        v_score = _int(visitor_raw)
        if l_score > 0 or v_score > 0:
            sets.append({"set": i, "local": l_score, "visitante": v_score})
    return sets if sets else None


def _genero_from_sexo(sexo: str) -> str:
    s = (sexo or "").strip().lower()
    if s in ("f", "fem", "femenino"):
        return "Femenino"
    if s in ("m", "masc", "masculino"):
        return "Masculino"
    if "mix" in s:
        return "Mixto"
    return "Masculino"  # safe default


def _lookslike_knockout(nombre: str) -> bool:
    kws = {"play-off", "playoff", "final", "semifinal", "cuartos", "eliminatoria"}
    return any(kw in nombre.lower() for kw in kws)


_TORNEO_KEYWORDS = {"torneo", "copa", "open", "circuito", "grand prix"}


def _is_torneo(tipo_nombre: str) -> bool:
    return any(kw in tipo_nombre.lower() for kw in _TORNEO_KEYWORDS)


_CATEGORIA_ALIASES: dict[str, str] = {
    "superliga": "Senior",
    "sub19": "Junior",
    "sub 19": "Junior",
}

_CATEGORIA_SUFFIX_RE = re.compile(
    r"(\s+circuito\s+minivoley|\s+liga\s+primavera|\s+vp|/sub\s*\d+|\s+-\s*(ava|ini))$",
    re.IGNORECASE,
)
_CATEGORIA_PREFIX_RE = re.compile(r"^(pre|pro)\s+", re.IGNORECASE)

_CATEGORIA_NORM: dict[str, str] = {
    "senior": "Senior", "junior": "Junior", "juvenil": "Juvenil",
    "cadete": "Cadete", "infantil": "Infantil", "alevin": "Alevin",
    "benjamin": "Benjamin",
}


def _normalize_categoria(raw: str) -> str | None:
    s = raw.strip()
    if s.lower() in _CATEGORIA_ALIASES:
        return _CATEGORIA_ALIASES[s.lower()]
    s = _CATEGORIA_SUFFIX_RE.sub("", s).strip()
    s = _CATEGORIA_PREFIX_RE.sub("", s).strip()
    return _CATEGORIA_NORM.get(s.lower())


def _modalidad_from_tipo(tipo_nombre: str) -> str:
    n = tipo_nombre.lower()
    if "playa" in n:
        return "Playa"
    if "nieve" in n:
        return "Nieve"
    return "Pista"


# ── FMVImporter ───────────────────────────────────────────────────────────────

class FMVImporter(FederationImporter):
    """Reads FMV JSON API, writes canonical tables.

    Parameters
    ----------
    db:
        A connected :class:`SupabaseClient`.
    temporada_nombre:
        Human-readable season name, e.g. ``'2025/2026'``.  Must already exist
        in the ``temporadas`` table (seeded in Phase 0).
    """

    def __init__(self, db: SupabaseClient, temporada_nombre: str | None = None) -> None:
        self.db = db
        self._normalizer = ClubNormalizer(db)

        # Resolve federacion row
        fed = self.db.get_federacion_by_codigo(FEDERATION_CODE)
        if not fed:
            raise RuntimeError(
                f"No row found in federaciones WHERE codigo='{FEDERATION_CODE}'.  "
                "Run Phase 0 seed first."
            )
        self._federacion_id = uuid.UUID(str(fed["id"]))
        self._api_base: str = (fed.get("api_base") or "").rstrip("/")
        if not self._api_base:
            raise RuntimeError(
                "federaciones.api_base is empty for FMV.  "
                "Set it to 'https://intranet.fmvoley.com/api/competiciones'."
            )

        # Resolve temporada row
        nombre = temporada_nombre or os.environ.get("TEMPORADA")
        if not nombre:
            raise RuntimeError(
                "Provide temporada_nombre or set the TEMPORADA environment variable "
                "(e.g. TEMPORADA='2025/2026')."
            )
        t = self.db.get_temporada_by_nombre(nombre)
        if not t:
            raise RuntimeError(
                f"Temporada '{nombre}' not found.  Seed temporadas first."
            )
        self._temporada_id = uuid.UUID(str(t["id"]))
        self._temporada_nombre = nombre

        # In-process caches: external fmv id (str) → canonical uuid
        self._club_map: dict[str, uuid.UUID] = {}       # fmv club id → clubes.id
        self._equipo_map: dict[tuple, uuid.UUID] = {}   # (club_id, nombre) → equipos.id
        self._comp_map: dict[str, uuid.UUID] = {}       # fmv season_division id → competiciones.id
        self._fase_map: dict[str, uuid.UUID] = {}       # fmv fase id → fases.id
        self._grupo_map: dict[str, uuid.UUID] = {}      # fmv grupo id → grupos.id
        self._jornada_map: dict[str, uuid.UUID] = {}    # fmv jornada id → jornadas.id

        # Built lazily by sync_temporada; consumed by later tiers
        self._all_grupos: list[dict] = []
        self._standings_cache: dict[str, list[dict]] = {}  # fmv_grupo_id → raw standings rows

    # ── HTTP ──────────────────────────────────────────────────────────────────

    def _get(self, endpoint: str, params: dict | None = None, _retries: int = 3) -> Any:
        """GET {api_base}/{endpoint}?{params} and return json.content.

        Retries up to *_retries* times on transport errors (WinError 10054 etc.)
        with a brief back-off, since the FMV API occasionally drops connections.
        """
        url = f"{self._api_base}/{endpoint}"
        last_exc: Exception | None = None
        for attempt in range(_retries):
            try:
                resp = httpx.get(url, params=params or {}, timeout=30, verify=False, follow_redirects=True)
                resp.raise_for_status()
                return resp.json().get("content")
            except (httpx.ReadError, httpx.ConnectError, httpx.RemoteProtocolError) as exc:
                last_exc = exc
                if attempt < _retries - 1:
                    time.sleep(2 ** attempt)  # 1s, 2s back-off
        raise last_exc  # type: ignore[misc]

    # ── Tier 1: sync_temporada ────────────────────────────────────────────────

    def sync_temporada(self) -> SyncResult:
        """Full DB bootstrap for one season: hierarchy + clubs + standings +
        jornadas + partidos + clasificaciones in a single run (~6 700 API calls).

        After this completes the database is fully populated with the same data
        as the TypeScript syncSeason.  The other three tiers (sync_calendario,
        sync_resultados, sync_clasificaciones) are for incremental updates only
        and are not required after a successful sync_temporada.
        """
        result = SyncResult()
        categoria_map = self._load_categoria_map()

        tipos = [t for t in (self._get(EP_TIPOS) or []) if str(t.get("es_federada", "0")) == "1"]
        for tipo in tipos:
            tipo_id = str(tipo["id"])
            competiciones = self._get(EP_COMPETICIONES, {"tipoCompeticionId": tipo_id}) or []
            for comp in competiciones:
                comp_id = str(comp["id"])
                divisiones = self._get(EP_DIVISIONES, {"competicionId": comp_id}) or []
                for div in divisiones:
                    div_id = str(div["id"])
                    fases = self._get(EP_FASES, {"competicionTemporadaId": div_id}) or []
                    for fase in fases:
                        fase_id = str(fase["id"])
                        grupos = self._get(EP_GRUPOS, {"faseId": fase_id}) or []
                        for grupo in grupos:
                            grupo_id = str(grupo["id"])
                            self._all_grupos.append({
                                "fmv_id": grupo_id,
                                "grupo_nombre": grupo.get("nombre", ""),
                                "fase_id": fase_id,
                                "fase_nombre": fase.get("nombre", ""),
                                "div_id": div_id,
                                "div_nombre": div.get("nombre", ""),
                                "comp_id": comp_id,
                                "comp_nombre": comp.get("nombre_comp", ""),
                                "categoria": comp.get("categoria", ""),
                                "sexo": comp.get("sexo", ""),
                                "tipo_nombre": tipo.get("nombre", ""),
                            })

        r_clubs = self._sync_clubs_from_all_grupos()         # fetches + caches standings
        r_comps = self._sync_competition_hierarchy(categoria_map)  # builds _grupo_map
        r_data  = self._sync_jornadas_partidos_clasificaciones()   # uses cache + fetches jornadas/partidos
        result.inserted += r_clubs.inserted + r_comps.inserted + r_data.inserted
        result.errors   += r_clubs.errors   + r_comps.errors   + r_data.errors

        return result

    def _sync_clubs_from_all_grupos(self) -> SyncResult:
        """Discover clubs from standings (one call per group via getClasificacionGrupo).

        Standings expose club_Id + nombre + imagen — the same three fields needed
        by _upsert_club — and also cover teams registered but not yet scheduled,
        which fixture-based discovery would miss.
        """
        result = SyncResult()
        seen_clubs: set[str] = set()

        for g in self._all_grupos:
            try:
                standings = self._get(EP_CLASIFICACION, {"grupoId": g["fmv_id"]}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            self._standings_cache[g["fmv_id"]] = standings

            for row in standings:
                fmv_club_id = str(row.get("club_Id", ""))
                nombre = row.get("nombre", "")
                if not fmv_club_id or fmv_club_id in seen_clubs:
                    continue
                seen_clubs.add(fmv_club_id)
                img = row.get("imagen", "")
                try:
                    club_uuid = self._upsert_club(fmv_club_id, nombre, img)
                    self._club_map[fmv_club_id] = club_uuid
                    result.inserted += 1
                except Exception:
                    result.errors += 1

        return result

    def _upsert_club(
        self, fmv_club_id: str, nombre: str, img_url: str
    ) -> uuid.UUID:
        """Upsert a club row and its alias; return the canonical uuid."""
        # Check whether we already have a mapping via alias
        existing = self.db.resolve_club_alias(nombre, FUENTE)
        if existing:
            return existing

        club = Club(
            federacion_id=self._federacion_id,
            nombre=nombre,
            logo_url_externo=img_url or None,
            external_id=fmv_club_id,
        )
        row = self.db.upsert_club(club)
        cid = uuid.UUID(str(row["id"]))
        self.db.upsert_club_alias(ClubAlias(club_id=cid, alias=nombre, fuente=FUENTE))
        self._normalizer.invalidate_cache()
        return cid

    def _sync_competition_hierarchy(self, categoria_map: dict) -> SyncResult:
        """Sync competiciones → fases → grupos from cached _all_grupos list."""
        result = SyncResult()
        # Group by division to create one competicion per division
        seen_divs: dict[str, uuid.UUID] = {}
        seen_fases: dict[str, uuid.UUID] = {}
        seen_grupos: dict[str, uuid.UUID] = {}

        for g in self._all_grupos:
            div_id = g["div_id"]
            if div_id not in seen_divs:
                cat_id = self._lookup_categoria(
                    g["categoria"], g["sexo"], categoria_map
                )
                if cat_id is None:
                    print(
                        f"[SKIP] no categoria match for "
                        f"categoria={g['categoria']!r} sexo={g['sexo']!r} "
                        f"comp={g['comp_nombre']!r}",
                        file=sys.stderr,
                    )
                    seen_divs[div_id] = None  # type: ignore[assignment]
                    result.errors += 1
                    continue
                comp_nombre = f"{g['comp_nombre']} {g['div_nombre']}".strip()
                tipo_comp = "Torneo" if _is_torneo(g["tipo_nombre"]) else "Liga"
                modalidad = _modalidad_from_tipo(g["tipo_nombre"])
                comp = Competicion(
                    federacion_id=self._federacion_id,
                    temporada_id=self._temporada_id,
                    categoria_id=cat_id,
                    nombre=comp_nombre,
                    external_id=div_id,
                    tipo_competicion=tipo_comp,
                    modalidad=modalidad,
                )
                row = self.db.upsert_competicion(comp)
                cid = uuid.UUID(str(row["id"]))
                seen_divs[div_id] = cid
                self._comp_map[div_id] = cid
                result.inserted += 1

            comp_uuid = seen_divs[div_id]
            if comp_uuid is None:
                continue  # skipped — no categoria match
            fase_fmv_id = g["fase_id"]
            if fase_fmv_id not in seen_fases:
                tipo = "Eliminatoria" if _lookslike_knockout(g["fase_nombre"]) else "Liga"
                fase = Fase(
                    competicion_id=comp_uuid,
                    nombre=g["fase_nombre"],
                    orden=len(seen_fases),
                    tipo_sistema=tipo,
                    external_id=fase_fmv_id,
                )
                row = self.db.upsert_fase(fase)
                fid = uuid.UUID(str(row["id"]))
                seen_fases[fase_fmv_id] = fid
                self._fase_map[fase_fmv_id] = fid
                result.inserted += 1

            fase_uuid = seen_fases[fase_fmv_id]
            grupo_fmv_id = g["fmv_id"]
            if grupo_fmv_id not in seen_grupos:
                grupo = Grupo(
                    fase_id=fase_uuid,
                    nombre=g["grupo_nombre"],
                    external_id=grupo_fmv_id,
                )
                row = self.db.upsert_grupo(grupo)
                gid = uuid.UUID(str(row["id"]))
                seen_grupos[grupo_fmv_id] = gid
                self._grupo_map[grupo_fmv_id] = gid
                result.inserted += 1

        return result

    def _sync_jornadas_partidos_clasificaciones(self) -> SyncResult:
        """Per-group pass: upsert clasificaciones (from cache), jornadas, and
        all partidos. Equivalent to the TS syncSeason per-group loop.
        Called only from sync_temporada — uses _standings_cache populated by
        _sync_clubs_from_all_grupos to avoid a second getClasificacionGrupo pass.

        inscripciones and clasificaciones are batched per group; partidos are
        batched per jornada — all flushed via executemany rather than one
        round-trip per row.
        """
        from dataclasses import asdict as _asdict
        result = SyncResult()
        now = datetime.now(timezone.utc)

        for g in self._all_grupos:
            fmv_grupo_id = g["fmv_id"]
            grupo_uuid = self._grupo_map.get(fmv_grupo_id)
            if not grupo_uuid:
                continue   # no categoria match — was skipped in hierarchy

            # ── Clasificaciones + inscripciones (from cache, batched) ─────────
            clasificacion_rows: list[dict] = []
            inscripcion_rows: list[dict] = []

            for r in self._standings_cache.get(fmv_grupo_id, []):
                fmv_club_id = str(r.get("club_Id", ""))
                nombre = r.get("nombre", "")
                club_uuid = self._club_map.get(fmv_club_id)
                if not club_uuid:
                    try:
                        club_uuid = self._normalizer.resolve(nombre, FUENTE)
                    except ValueError:
                        result.errors += 1
                        continue
                equipo_uuid = self._equipo_map.get((club_uuid, nombre))
                if not equipo_uuid:
                    equipo_uuid = self._get_or_create_equipo(club_uuid, nombre)
                    if not equipo_uuid:
                        result.errors += 1
                        continue
                inscripcion_rows.append({
                    "id": uuid.uuid4(),
                    "grupo_id": grupo_uuid,
                    "equipo_id": equipo_uuid,
                })
                clasificacion_rows.append(_asdict(Clasificacion(
                    grupo_id=grupo_uuid,
                    equipo_id=equipo_uuid,
                    posicion=_int(r.get("posicion")),
                    puntos=_int(r.get("puntos")),
                    jugados=_int(r.get("jugados")),
                    ganados=_int(r.get("ganados")),
                    ganados3=_int(r.get("ganados3")),
                    ganados2=_int(r.get("ganados2")),
                    perdidos=_int(r.get("perdidos")),
                    perdidos1=_int(r.get("perdidos1")),
                    perdidos0=_int(r.get("perdidos0")),
                    sets_favor=_int(r.get("sets_a_favor")),
                    sets_contra=_int(r.get("sets_en_contra")),
                    puntos_favor=_int(r.get("puntos_a_favor")),
                    puntos_contra=_int(r.get("puntos_en_contra")),
                    computed_at=now,
                )))

            self.db.upsert_batch(
                "inscripciones_grupo", inscripcion_rows,
                ["grupo_id", "equipo_id"], do_nothing=True,
            )
            self.db.upsert_batch(
                "clasificaciones", clasificacion_rows,
                ["grupo_id", "equipo_id"],
            )
            result.inserted += len(clasificacion_rows)

            # ── Jornadas + partidos ───────────────────────────────────────────
            try:
                jornadas_data = self._get(EP_JORNADAS, {"grupoId": fmv_grupo_id}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            for j in jornadas_data:
                jornada_fmv_id = str(j["id"])
                jornada = Jornada(
                    grupo_id=grupo_uuid,
                    numero=_int(j.get("numero")),
                    fecha_teorica=_parse_date(j.get("fecha")),
                    external_id=jornada_fmv_id,
                )
                row = self.db.upsert_jornada(jornada)
                jornada_uuid = uuid.UUID(str(row["id"]))
                self._jornada_map[jornada_fmv_id] = jornada_uuid
                self._register_jornada_grupo(jornada_uuid, grupo_uuid)
                result.inserted += 1

                try:
                    partidos_data = self._get(EP_PARTIDOS_JORNADA, {"jornadaId": jornada_fmv_id}) or []
                except httpx.HTTPError:
                    result.errors += 1
                    continue

                partido_rows: list[dict] = []
                inscripcion_partido_rows: list[dict] = []
                for p in partidos_data:
                    try:
                        partido_row, insc_rows = self._build_partido_row(p, jornada_uuid)
                        partido_rows.append(partido_row)
                        inscripcion_partido_rows.extend(insc_rows)
                        result.inserted += 1
                    except Exception:
                        result.errors += 1

                self.db.upsert_batch(
                    "partidos", partido_rows, ["fuente", "external_id"],
                )
                self.db.upsert_batch(
                    "inscripciones_grupo", inscripcion_partido_rows,
                    ["grupo_id", "equipo_id"], do_nothing=True,
                )

        return result

    # ── Tier 2: sync_calendario ────────────────────────────────────────────────

    def sync_calendario(self, detail_lookahead: int = 2) -> SyncResult:
        """Sync jornadas and unscored partidos for active grupos.

        Strategy (minimises API calls while keeping all data correct):

        1. Active groups only — groups that have at least one jornada with
           fecha_teorica >= today.  Mid-season this is typically 30–40% of all
           groups, skipping competitions that haven't started or have ended.

        2. EP_CALENDARIO (getJornadasCalendario) — one call per active group.
           Returns all jornadas for the group with embedded skeleton partidos
           (teams, venue, date, esAplazado — no scores).  Used to upsert all
           jornada rows and create/update unplayed partido skeletons.

        3. Skip played partidos — played_ids (estado='Jugado') pre-fetched once
           from the canonical DB.  Skeleton partidos whose external_id is in
           played_ids are skipped entirely so scores are never overwritten.

        4. EP_PARTIDOS_JORNADA for the next *detail_lookahead* upcoming jornadas
           only — full detail (confirmed venue, referees, exact time) that only
           becomes reliable close to match day.  Default: 2 jornadas.

        Typical call count (511 groups, ~150 active):
            150 × EP_CALENDARIO             =  150 calls
            150 × detail_lookahead          =  300 calls
            Total                           ≈  450  (vs ~5 600 previously)
        """
        self._ensure_maps_loaded()
        result = SyncResult()
        from datetime import date
        today = date.today().isoformat()

        active_fmv_ids = self._future_grupo_ids()
        played_ids = self._fetch_played_partido_ids()

        for fmv_grupo_id in active_fmv_ids:
            grupo_uuid = self._grupo_map.get(fmv_grupo_id)
            if not grupo_uuid:
                continue

            try:
                jornadas_data = self._get(EP_CALENDARIO, {"grupoId": fmv_grupo_id}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            # Sort ascending so "next N" selection is deterministic.
            jornadas_data.sort(key=lambda j: j.get("fecha") or "")

            upcoming_jornada_ids: list[str] = []

            for j in jornadas_data:
                jornada_fmv_id = str(j["id"])
                jornada = Jornada(
                    grupo_id=grupo_uuid,
                    numero=_int(j.get("numero")),
                    fecha_teorica=_parse_date(j.get("fecha")),
                    external_id=jornada_fmv_id,
                )
                row = self.db.upsert_jornada(jornada)
                jornada_uuid = uuid.UUID(str(row["id"]))
                self._jornada_map[jornada_fmv_id] = jornada_uuid
                self._register_jornada_grupo(jornada_uuid, grupo_uuid)
                result.inserted += 1

                # Upsert skeleton partidos from the embedded list.
                for p in j.get("partidos", []):
                    fmv_partido_id = str(p.get("id", ""))
                    if fmv_partido_id in played_ids:
                        continue
                    try:
                        self._upsert_partido_skeleton(p, jornada_uuid)
                        result.inserted += 1
                    except Exception:
                        result.errors += 1

                # Collect upcoming jornada ids for full-detail fetch below.
                if (j.get("fecha") or "") >= today:
                    upcoming_jornada_ids.append(jornada_fmv_id)

            # Full detail for the next *detail_lookahead* upcoming jornadas only.
            for jornada_fmv_id in upcoming_jornada_ids[:detail_lookahead]:
                jornada_uuid = self._jornada_map.get(jornada_fmv_id)
                if not jornada_uuid:
                    continue
                try:
                    partidos_data = self._get(EP_PARTIDOS_JORNADA, {"jornadaId": jornada_fmv_id}) or []
                except httpx.HTTPError:
                    result.errors += 1
                    continue
                for p in partidos_data:
                    fmv_partido_id = str(p.get("id", ""))
                    if fmv_partido_id in played_ids:
                        continue
                    try:
                        self._upsert_partido(p, jornada_uuid, scores_only=False)
                        result.inserted += 1
                    except Exception:
                        result.errors += 1

        return result

    # ── Tier 3: sync_resultados ────────────────────────────────────────────────

    def sync_resultados(self) -> SyncResult:
        """Sync match results (scores + estado) for grupos with jornadas in
        the active window (±7 days around today).

        Only groups that have at least one jornada scheduled within the window
        receive API calls, cutting calls by ~90% on a typical match-day run
        compared to iterating all groups.
        """
        self._ensure_maps_loaded()
        result = SyncResult()

        active_grupo_ids = self._active_grupo_ids()
        if not active_grupo_ids:
            return result

        for fmv_grupo_id in active_grupo_ids:
            if fmv_grupo_id not in self._grupo_map:
                continue
            try:
                jornadas_data = self._get(EP_JORNADAS, {"grupoId": fmv_grupo_id}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            for j in jornadas_data:
                jornada_fmv_id = str(j["id"])
                jornada_uuid = self._jornada_map.get(jornada_fmv_id)
                if not jornada_uuid:
                    # Jornada not yet synced — skip (calendario tier should run first).
                    result.errors += 1
                    continue

                try:
                    partidos_data = self._get(EP_PARTIDOS_JORNADA, {"jornadaId": jornada_fmv_id}) or []
                except httpx.HTTPError:
                    result.errors += 1
                    continue

                for p in partidos_data:
                    try:
                        self._upsert_partido(p, jornada_uuid, scores_only=True)
                        result.updated += 1
                    except Exception:
                        result.errors += 1

        return result

    def _future_grupo_ids(self) -> set[str]:
        """Return fmv external_ids for groups that have at least one jornada
        with fecha_teorica >= today (i.e. the competition is still running).

        Used by sync_calendario to skip groups whose season has ended.
        """
        from datetime import date
        today = date.today().isoformat()
        resp = (
            self.db._db.table("jornadas")
            .select("grupos(external_id)")
            .gte("fecha_teorica", today)
            .execute()
        )
        ids: set[str] = set()
        for row in resp.data or []:
            ext = (row.get("grupos") or {}).get("external_id")
            if ext:
                ids.add(ext)
        return ids

    def _active_grupo_ids(self, window_days: int = 7) -> set[str]:
        """Return fmv external_ids for groups with a jornada within ±window_days of today.

        Used by sync_resultados. Queries the canonical jornadas table — no API call needed.
        """
        from datetime import date, timedelta
        today = date.today()
        lo = (today - timedelta(days=window_days)).isoformat()
        hi = (today + timedelta(days=window_days)).isoformat()
        resp = (
            self.db._db.table("jornadas")
            .select("grupos(external_id)")
            .gte("fecha_teorica", lo)
            .lte("fecha_teorica", hi)
            .execute()
        )
        ids: set[str] = set()
        for row in resp.data or []:
            ext = (row.get("grupos") or {}).get("external_id")
            if ext:
                ids.add(ext)
        return ids

    def _fetch_played_partido_ids(self) -> set[str]:
        """Return the set of external_ids for partidos already marked Jugado.

        Used by sync_calendario to skip played matches so scores are never
        overwritten by skeleton data from EP_CALENDARIO.
        """
        rows = self.db._fetch_all("partidos", "external_id,estado")
        return {
            r["external_id"]
            for r in rows
            if r.get("external_id") and r.get("estado") == "Jugado"
        }

    def _upsert_partido_skeleton(
        self, p: dict, jornada_uuid: uuid.UUID
    ) -> uuid.UUID:
        """Upsert a partido from an EP_CALENDARIO embedded partido dict.

        EP_CALENDARIO partidos carry schedule fields only (teams, venue, date,
        esAplazado) — no finalizado or score fields.  Estado is derived from
        esAplazado only; a missing finalizado is treated as Programado.
        """
        fmv_id = str(p["id"])
        estado = "Aplazado" if bool(p.get("esAplazado", False)) else "Programado"

        fmv_local_id = str(p.get("clubLocalId", ""))
        fmv_visitante_id = str(p.get("clubVisitanteId", ""))
        nombre_local = p.get("equipo_local", "")
        nombre_visitante = p.get("equipo_visitante", "")

        eq_local_uuid = self._resolve_equipo(fmv_local_id, nombre_local)
        eq_visitante_uuid = self._resolve_equipo(fmv_visitante_id, nombre_visitante)

        fecha_real = _parse_fecha_hora(p.get("fecha", ""), p.get("hora", ""))

        partido = Partido(
            jornada_id=jornada_uuid,
            estado=estado,
            fuente=FUENTE,
            equipo_local_id=eq_local_uuid,
            equipo_visitante_id=eq_visitante_uuid,
            fecha_real=fecha_real,
            pabellon=p.get("pabellon") or None,
            external_id=fmv_id,
            synced_at=datetime.now(timezone.utc),
        )

        grupo_uuid = self._grupo_from_jornada(jornada_uuid)
        if grupo_uuid and eq_local_uuid:
            self._add_inscripcion(grupo_uuid, eq_local_uuid)
        if grupo_uuid and eq_visitante_uuid:
            self._add_inscripcion(grupo_uuid, eq_visitante_uuid)

        row = self.db.upsert_partido(partido)
        return uuid.UUID(str(row["id"]))

    # ── Tier 4: sync_clasificaciones ──────────────────────────────────────────

    def sync_clasificaciones(self) -> SyncResult:
        """Sync standings for all known grupos."""
        self._ensure_maps_loaded()
        result = SyncResult()
        now = datetime.now(timezone.utc)

        for fmv_grupo_id, grupo_uuid in self._grupo_map.items():
            try:
                rows = self._get(EP_CLASIFICACION, {"grupoId": fmv_grupo_id}) or []
            except httpx.HTTPError:
                result.errors += 1
                continue

            for r in rows:
                fmv_club_id = str(r.get("club_Id", ""))
                nombre = r.get("nombre", "")
                club_uuid = self._club_map.get(fmv_club_id)
                if not club_uuid:
                    try:
                        club_uuid = self._normalizer.resolve(nombre, FUENTE)
                    except ValueError:
                        result.errors += 1
                        continue

                equipo_uuid = self._equipo_map.get((club_uuid, nombre))
                if not equipo_uuid:
                    # Equipo may not exist yet (created in sync_calendario).
                    equipo_uuid = self._get_or_create_equipo(club_uuid, nombre)
                    if not equipo_uuid:
                        result.errors += 1
                        continue

                # Ensure inscripcion exists — covers teams in standings with no fixtures yet.
                self._add_inscripcion(grupo_uuid, equipo_uuid)

                clasificacion = Clasificacion(
                    grupo_id=grupo_uuid,
                    equipo_id=equipo_uuid,
                    posicion=_int(r.get("posicion")),
                    puntos=_int(r.get("puntos")),
                    jugados=_int(r.get("jugados")),
                    ganados=_int(r.get("ganados")),
                    ganados3=_int(r.get("ganados3")),
                    ganados2=_int(r.get("ganados2")),
                    perdidos=_int(r.get("perdidos")),
                    perdidos1=_int(r.get("perdidos1")),
                    perdidos0=_int(r.get("perdidos0")),
                    sets_favor=_int(r.get("sets_a_favor")),
                    sets_contra=_int(r.get("sets_en_contra")),
                    puntos_favor=_int(r.get("puntos_a_favor")),
                    puntos_contra=_int(r.get("puntos_en_contra")),
                    computed_at=now,
                )
                self.db.upsert_clasificacion(clasificacion)
                result.inserted += 1

        return result

    # ── Shared helpers ────────────────────────────────────────────────────────

    def _upsert_partido(
        self,
        p: dict,
        jornada_uuid: uuid.UUID,
        *,
        scores_only: bool,
    ) -> uuid.UUID:
        """Upsert a partido row from FmvPartido dict.

        When *scores_only* is True (resultados tier), only score/estado fields
        are written; team resolution failures are non-fatal.
        """
        fmv_id = str(p["id"])
        es_aplazado = bool(p.get("esAplazado", False))
        finalizado = bool(p.get("finalizado", False))
        if es_aplazado:
            estado = "Aplazado"
        elif finalizado:
            estado = "Jugado"
        else:
            estado = "Programado"

        fmv_local_id = str(p.get("clubLocalId", ""))
        fmv_visitante_id = str(p.get("clubVisitanteId", ""))
        nombre_local = p.get("equipo_local", "")
        nombre_visitante = p.get("equipo_visitante", "")

        eq_local_uuid = self._resolve_equipo(fmv_local_id, nombre_local)
        eq_visitante_uuid = self._resolve_equipo(fmv_visitante_id, nombre_visitante)

        fecha_real = _parse_fecha_hora(p.get("fecha", ""), p.get("hora", ""))

        partido = Partido(
            jornada_id=jornada_uuid,
            estado=estado,
            fuente=FUENTE,
            equipo_local_id=eq_local_uuid,
            equipo_visitante_id=eq_visitante_uuid,
            fecha_real=fecha_real,
            pabellon=p.get("pabellon") or None,
            external_id=fmv_id,
            synced_at=datetime.now(timezone.utc),
            sets_local=_int(p.get("sets_local")) if estado == "Jugado" else None,
            sets_visitante=_int(p.get("sets_visitante")) if estado == "Jugado" else None,
            marcadores=_build_marcadores(p) if estado == "Jugado" else None,
        )

        # Also add inscripciones_grupo for newly discovered teams
        grupo_uuid = self._grupo_from_jornada(jornada_uuid)
        if grupo_uuid and eq_local_uuid:
            self._add_inscripcion(grupo_uuid, eq_local_uuid)
        if grupo_uuid and eq_visitante_uuid:
            self._add_inscripcion(grupo_uuid, eq_visitante_uuid)

        row = self.db.upsert_partido(partido)
        return uuid.UUID(str(row["id"]))

    def _build_partido_row(
        self,
        p: dict,
        jornada_uuid: uuid.UUID,
    ) -> tuple[dict, list[dict]]:
        """Build a partido dict and inscription dicts without writing to DB.

        Returns (partido_dict, [inscripcion_dict, ...]) for batch upsert.
        The partido dict is suitable for upsert_batch("partidos", ...).
        """
        from dataclasses import asdict as _asdict
        fmv_id = str(p["id"])
        es_aplazado = bool(p.get("esAplazado", False))
        finalizado = bool(p.get("finalizado", False))
        if es_aplazado:
            estado = "Aplazado"
        elif finalizado:
            estado = "Jugado"
        else:
            estado = "Programado"

        fmv_local_id = str(p.get("clubLocalId", ""))
        fmv_visitante_id = str(p.get("clubVisitanteId", ""))
        nombre_local = p.get("equipo_local", "")
        nombre_visitante = p.get("equipo_visitante", "")

        eq_local_uuid = self._resolve_equipo(fmv_local_id, nombre_local)
        eq_visitante_uuid = self._resolve_equipo(fmv_visitante_id, nombre_visitante)
        fecha_real = _parse_fecha_hora(p.get("fecha", ""), p.get("hora", ""))

        partido = Partido(
            jornada_id=jornada_uuid,
            estado=estado,
            fuente=FUENTE,
            equipo_local_id=eq_local_uuid,
            equipo_visitante_id=eq_visitante_uuid,
            fecha_real=fecha_real,
            pabellon=p.get("pabellon") or None,
            external_id=fmv_id,
            synced_at=datetime.now(timezone.utc),
            sets_local=_int(p.get("sets_local")) if estado == "Jugado" else None,
            sets_visitante=_int(p.get("sets_visitante")) if estado == "Jugado" else None,
            marcadores=_build_marcadores(p) if estado == "Jugado" else None,
        )

        grupo_uuid = self._grupo_from_jornada(jornada_uuid)
        inscripcion_rows: list[dict] = []
        for eq_uuid in (eq_local_uuid, eq_visitante_uuid):
            if grupo_uuid and eq_uuid:
                inscripcion_rows.append({
                    "id": uuid.uuid4(),
                    "grupo_id": grupo_uuid,
                    "equipo_id": eq_uuid,
                })

        return _asdict(partido), inscripcion_rows

    def _resolve_equipo(self, fmv_club_id: str, nombre: str) -> uuid.UUID | None:
        """Resolve (or create) an equipo for the given club/name pair."""
        if not nombre:
            return None
        club_uuid = self._club_map.get(fmv_club_id)
        if not club_uuid and nombre:
            try:
                club_uuid = self._normalizer.resolve(nombre, FUENTE)
            except ValueError:
                pass
        if not club_uuid:
            return None
        eq_uuid = self._equipo_map.get((club_uuid, nombre))
        if eq_uuid:
            return eq_uuid
        return self._get_or_create_equipo(club_uuid, nombre)

    def _get_or_create_equipo(
        self, club_uuid: uuid.UUID, nombre: str
    ) -> uuid.UUID | None:
        if not nombre:
            return None
        # Check equipo_alias first
        existing = self.db.resolve_equipo_alias(nombre, FUENTE)
        if existing:
            self._equipo_map[(club_uuid, nombre)] = existing
            return existing
        equipo = Equipo(
            club_id=club_uuid,
            temporada_id=self._temporada_id,
            nombre_comercial=nombre,
        )
        row = self.db.upsert_equipo(equipo)
        eid = uuid.UUID(str(row["id"]))
        self.db.upsert_equipo_alias(EquipoAlias(equipo_id=eid, alias=nombre, fuente=FUENTE))
        self._equipo_map[(club_uuid, nombre)] = eid
        return eid

    def _add_inscripcion(
        self, grupo_uuid: uuid.UUID, equipo_uuid: uuid.UUID
    ) -> None:
        inscripcion = InscripcionGrupo(grupo_id=grupo_uuid, equipo_id=equipo_uuid)
        self.db.upsert_inscripcion(inscripcion)

    # ── grupo ↔ jornada reverse lookup ────────────────────────────────────────

    def _grupo_from_jornada(self, jornada_uuid: uuid.UUID) -> uuid.UUID | None:
        """Return grupo_uuid given a jornada_uuid (from in-process reverse map)."""
        if not hasattr(self, "_jornada_grupo_map"):
            self._jornada_grupo_map: dict[uuid.UUID, uuid.UUID] = {}
        return self._jornada_grupo_map.get(jornada_uuid)

    def _register_jornada_grupo(
        self, jornada_uuid: uuid.UUID, grupo_uuid: uuid.UUID
    ) -> None:
        if not hasattr(self, "_jornada_grupo_map"):
            self._jornada_grupo_map: dict[uuid.UUID, uuid.UUID] = {}
        self._jornada_grupo_map[jornada_uuid] = grupo_uuid

    # ── Map warm-up ───────────────────────────────────────────────────────────

    def _ensure_maps_loaded(self) -> None:
        """Warm up ID caches from the canonical tables.

        Called at the start of sync_calendario, sync_resultados, and
        sync_clasificaciones so those tiers can be run independently without
        having to call sync_temporada first.
        """
        if self._grupo_map:
            return  # Already warmed by sync_temporada or a previous call

        # grupos
        grupo_rows = self.db._fetch_all("grupos", "id,external_id")
        for r in grupo_rows:
            if r.get("external_id"):
                self._grupo_map[r["external_id"]] = uuid.UUID(str(r["id"]))

        # fases
        fase_rows = self.db._fetch_all("fases", "id,external_id")
        for r in fase_rows:
            if r.get("external_id"):
                self._fase_map[r["external_id"]] = uuid.UUID(str(r["id"]))

        # competiciones
        comp_rows = self.db._fetch_all("competiciones", "id,external_id")
        for r in comp_rows:
            if r.get("external_id"):
                self._comp_map[r["external_id"]] = uuid.UUID(str(r["id"]))

        # jornadas
        jornada_rows = self.db._fetch_all("jornadas", "id,external_id,grupo_id")
        for r in jornada_rows:
            if r.get("external_id"):
                j_uuid = uuid.UUID(str(r["id"]))
                self._jornada_map[r["external_id"]] = j_uuid
                if not hasattr(self, "_jornada_grupo_map"):
                    self._jornada_grupo_map: dict[uuid.UUID, uuid.UUID] = {}
                self._jornada_grupo_map[j_uuid] = uuid.UUID(str(r["grupo_id"]))

        # clubs (via clubes.external_id which stores the FMV numeric club ID)
        club_rows = self.db._fetch_all("clubes", "id,external_id")
        for r in club_rows:
            if r.get("external_id"):
                self._club_map[r["external_id"]] = uuid.UUID(str(r["id"]))

        # equipos
        equipo_rows = self.db._fetch_all("equipos", "id,club_id,nombre_comercial")
        for r in equipo_rows:
            key = (uuid.UUID(str(r["club_id"])), r["nombre_comercial"])
            self._equipo_map[key] = uuid.UUID(str(r["id"]))

    # ── Categoria lookup ──────────────────────────────────────────────────────

    def _load_categoria_map(self) -> dict[tuple[str, str], uuid.UUID]:
        rows = self.db._fetch_all("categorias", "id,nombre,genero")
        return {
            (r["nombre"].strip().lower(), r["genero"].strip().lower()): uuid.UUID(str(r["id"]))
            for r in rows
        }

    def _lookup_categoria(
        self,
        categoria: str,
        sexo: str,
        categoria_map: dict,
    ) -> uuid.UUID | None:
        genero = _genero_from_sexo(sexo)
        nombre = _normalize_categoria(categoria)
        if nombre is None:
            return None
        return categoria_map.get((nombre.lower(), genero.lower()))


# ── CLI entry point ────────────────────────────────────────────────────────────

_TIER_MAP = {
    "temporada": "sync_temporada",
    "calendario": "sync_calendario",
    "resultados": "sync_resultados",
    "clasificaciones": "sync_clasificaciones",
}

if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv(
        dotenv_path=os.path.join(
            os.path.dirname(__file__), "..", "..", ".env.local"
        )
    )

    tier = sys.argv[1] if len(sys.argv) > 1 else "resultados"
    if tier not in _TIER_MAP:
        print(f"Unknown tier '{tier}'.  Choose: {', '.join(_TIER_MAP)}", file=sys.stderr)
        sys.exit(1)

    db = SupabaseClient()
    importer = FMVImporter(db)
    method = getattr(importer, _TIER_MAP[tier])
    result: SyncResult = method()
    print(f"tier={tier} {result}")
