"""HTML parsers for fvcl.es (Clupik/Leverade platform).

All functions are pure (stateless) — they accept raw HTML strings and return
plain Python dicts/lists.  No DB access here.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from bs4 import BeautifulSoup

_TZ_CEST = timezone(timedelta(hours=2))


# ── Helpers ───────────────────────────────────────────────────────────────────

def _int(value: object, default: int = 0) -> int:
    if value is None:
        return default
    try:
        return int(str(value).strip())
    except (ValueError, TypeError):
        return default


def _parse_datetime_gmt2(s: str) -> datetime | None:
    s = s.strip()
    for fmt in ("%d/%m/%Y %H:%M", "%d/%m/%Y %H.%M", "%Y-%m-%dT%H:%M", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(s, fmt)
            return dt.replace(tzinfo=_TZ_CEST).astimezone(timezone.utc)
        except ValueError:
            continue
    return None


def _extract_team_id_from_href(href: str) -> int | None:
    m = re.search(r"/(?:tournament/\d+/)?team/(\d+)", href)
    if m:
        return int(m.group(1))
    return None


def _parse_set_scores(text: str) -> list[dict]:
    """Parse '25-20 / 18-25 / 15-10' into marcadores list."""
    marcadores = []
    parts = re.split(r"[/,|]", text)
    for i, part in enumerate(parts, start=1):
        part = part.strip()
        m = re.match(r"(\d+)\s*[-–]\s*(\d+)", part)
        if m:
            local = int(m.group(1))
            visitante = int(m.group(2))
            if local > 0 or visitante > 0:
                marcadores.append({"set": i, "local": local, "visitante": visitante})
    return marcadores


def _parse_result(result_text: str) -> tuple[int | None, int | None]:
    """Parse '3-2' or '3 - 2' into (home_sets, away_sets)."""
    m = re.match(r"(\d+)\s*[-–]\s*(\d+)", result_text.strip())
    if m:
        return int(m.group(1)), int(m.group(2))
    return None, None


# ── Public parsers ────────────────────────────────────────────────────────────

def parse_tournaments_listing(html: str) -> list[dict]:
    """Parse the /es/tournaments table into a list of tournament dicts.

    Column layout (0-indexed td positions):
      0: link whose href contains /es/tournament/{TID}/
      1: nombre
      4: categoria_raw (empty string for Copa / multi-category tournaments)
      5: genero

    Returns [{tid, nombre, categoria_raw, genero}].
    """
    soup = BeautifulSoup(html, "html.parser")
    results = []
    for table in soup.find_all("table", class_="tabletype-public"):
        for tr in table.find_all("tr"):
            cells = tr.find_all("td")
            if len(cells) < 2:
                continue
            link = cells[0].find("a", href=True)
            if not link:
                continue
            m = re.search(r"/(?:es/)?tournament/(\d+)/", link["href"])
            if not m:
                continue
            tid = int(m.group(1))
            nombre = cells[1].get_text(strip=True)
            categoria_raw = cells[4].get_text(strip=True) if len(cells) > 4 else ""
            genero = cells[5].get_text(strip=True) if len(cells) > 5 else ""
            results.append({
                "tid": tid,
                "nombre": nombre,
                "categoria_raw": categoria_raw or None,
                "genero": genero,
            })
    return results


def parse_tournament_ids(html: str) -> list[int]:
    """Extract all TIDs from the /es/tournaments page."""
    return sorted({r["tid"] for r in parse_tournaments_listing(html)})


def parse_group_ids(html: str) -> list[tuple[int, str]]:
    """Extract all GIDs + labels from a ranking page (nav tabs list all groups).

    Returns a list of (gid, label) tuples, ordered by GID.  The label is the
    visible tab text (e.g. "Grupo Norte", "Playoffs") — used to name the grupo
    row and to detect knockout phases.
    """
    soup = BeautifulSoup(html, "html.parser")
    seen: dict[int, str] = {}
    for a in soup.find_all("a", href=True):
        m = re.search(r"/ranking/(\d+)", a["href"])
        if m:
            gid = int(m.group(1))
            if gid not in seen:
                label = a.get_text(strip=True)
                seen[gid] = label or f"Grupo {gid}"
    return sorted(seen.items())


def parse_standings(html: str) -> list[dict]:
    """Parse standings table from /tournament/{TID}/ranking/{GID}.

    Actual Clupik column layout (0-indexed td positions):
      0: A/D badge — contains team link href (/es/team/{ID})
      1: position
      2: team name (text only, no href)
      3: puntos
      4: jugados
      5: ganados
      6: empatados  (always 0 in volleyball)
      7: perdidos
      8: ganados3
      9: ganados2
     10: perdidos1
     11: perdidos0
     12: sets_favor
     13: sets_contra
     14: diferencia  (skip)
     15: puntos_favor
     16: puntos_contra
    """
    soup = BeautifulSoup(html, "html.parser")
    rows = []
    for table in soup.find_all("table", class_="tabletype-public"):
        for tr in table.find_all("tr"):
            cells = tr.find_all("td")
            if len(cells) < 8:
                continue

            # Team ID lives in the A/D cell (col 0) link
            ad_cell = cells[0]
            team_link = ad_cell.find("a", href=True)
            team_id: int | None = None
            if team_link:
                team_id = _extract_team_id_from_href(team_link["href"])

            # Logo URL lives in col 2 (colstyle-nombre) as a CDN img tag
            nombre_cell = cells[2] if len(cells) > 2 else None
            team_name = nombre_cell.get_text(strip=True) if nombre_cell else ""
            if not team_name:
                continue

            logo_url: str | None = None
            if nombre_cell:
                img = nombre_cell.find("img", src=True)
                if img:
                    logo_url = re.sub(r"\.\d+x\d+\.", ".200x200.", img["src"])

            def _cell(idx: int) -> int:
                if idx < len(cells):
                    return _int(cells[idx].get_text(strip=True))
                return 0

            perdidos1 = _cell(10)
            perdidos0 = _cell(11)

            rows.append({
                "position":     _cell(1),
                "team_name":    team_name,
                "team_id":      team_id,
                "logo_url":     logo_url,
                "puntos":       _cell(3),
                "jugados":      _cell(4),
                "ganados":      _cell(5),
                "ganados3":     _cell(8),
                "ganados2":     _cell(9),
                "perdidos":     _cell(7),
                "perdidos1":    perdidos1,
                "perdidos0":    perdidos0,
                "sets_favor":   _cell(12),
                "sets_contra":  _cell(13),
                "puntos_favor": _cell(15),
                "puntos_contra":_cell(16),
            })
    return rows


def _team_names_from_equipo_cell(cell) -> tuple[str, str]:
    """Extract (home_name, away_name) from a colstyle-equipo td.

    Clupik renders each team as:
        <span><img alt="TEAM NAME" ...><span class="ellipsis" title="TEAM NAME">TEAM NAME</span></span>
    We prefer the title attribute on the ellipsis span; fall back to img alt.
    """
    names: list[str] = []
    for span in cell.find_all("span", recursive=False):
        ellipsis = span.find("span", class_="ellipsis")
        if ellipsis:
            name = ellipsis.get("title") or ellipsis.get_text(strip=True)
            if name:
                names.append(name)
                continue
        img = span.find("img")
        if img and img.get("alt"):
            names.append(img["alt"])
    home = names[0] if len(names) > 0 else ""
    away = names[1] if len(names) > 1 else ""
    return home, away


def _parse_parciales_cell(cell) -> tuple[int | None, int | None, list[dict]]:
    """Parse the colstyle-parciales td.

    Structure: one <span class="vertical-result"> per column of scores.
    The first span contains the final set tally (home/away sets won, bold).
    Subsequent spans contain per-set scores (25-21, etc.).

    Returns (home_sets, away_sets, marcadores).
    """
    vr_spans = cell.find_all("span", class_="vertical-result")
    if not vr_spans:
        return None, None, []

    # First vertical-result: final score (bold partial-result spans)
    home_sets: int | None = None
    away_sets: int | None = None
    first = vr_spans[0]
    partials = first.find_all("span", class_="partial-result")
    if len(partials) >= 2:
        h = _int(partials[0].get_text(strip=True), -1)
        a = _int(partials[1].get_text(strip=True), -1)
        if h >= 0 and a >= 0 and (h > 0 or a > 0):
            home_sets, away_sets = h, a

    # Remaining vertical-results: per-set scores
    marcadores: list[dict] = []
    for i, vr in enumerate(vr_spans[1:], start=1):
        partials = vr.find_all("span", class_="partial-result")
        if len(partials) < 2:
            continue
        local = _int(partials[0].get_text(strip=True))
        visitante = _int(partials[1].get_text(strip=True))
        if local > 0 or visitante > 0:
            marcadores.append({"set": i, "local": local, "visitante": visitante})

    return home_sets, away_sets, marcadores


def parse_calendar(html: str) -> list[dict]:
    """Parse calendar table from /tournament/{TID}/calendar/{GID}/all.

    Actual Clupik column layout:
      col 0 (colstyle-equipo):   match link + home/away team names
      col 1 (colstyle-video):    empty
      col 2 (colstyle-fecha):    date+venue (data-sort attr has UTC datetime)
      col 3 (colstyle-parciales): final score + per-set scores as vertical-result spans
      col 4 (colstyle-resultado): repeat of date (ignored)

    Returns one dict per match row.  fecha_real is UTC-aware or None.
    """
    soup = BeautifulSoup(html, "html.parser")
    matches = []

    for table in soup.find_all("table", class_="tabletype-public"):
        for tr in table.find_all("tr"):
            cells = tr.find_all("td")
            if len(cells) < 3:
                continue

            equipo_cell = cells[0]

            # Match ID from the link in col 0
            match_id: int | None = None
            match_link = equipo_cell.find("a", href=True)
            if match_link:
                m = re.search(r"/match/(\d+)/", match_link["href"])
                if m:
                    match_id = int(m.group(1))

            home_name, away_name = _team_names_from_equipo_cell(equipo_cell)
            if not home_name and not away_name:
                continue

            # Team IDs: Clupik embeds team links on the team page but NOT in
            # the calendar row — team IDs must be resolved via standings or
            # a separate team lookup.  We leave them None here.
            home_tid: int | None = None
            away_tid: int | None = None

            # Date + venue from col 2 (colstyle-fecha)
            fecha_real: "datetime | None" = None
            venue: str | None = None
            if len(cells) > 2:
                fecha_cell = cells[2]
                sort_span = fecha_cell.find("span", attrs={"data-sort": True})
                if sort_span:
                    # data-sort = "2 2026-04-11 08:00:00 TeamName" (UTC already)
                    sort_val = sort_span["data-sort"].strip()
                    parts = sort_val.split(" ", 2)
                    if len(parts) >= 2:
                        # parts[0] is jornada number, parts[1] is date, parts[2] is time+name
                        date_str = parts[1]
                        time_str = parts[2].split(" ")[0] if len(parts) > 2 else "00:00:00"
                        try:
                            fecha_real = datetime.strptime(
                                f"{date_str} {time_str}", "%Y-%m-%d %H:%M:%S"
                            ).replace(tzinfo=timezone.utc)
                        except ValueError:
                            pass
                    # Venue from the ellipsis span inside fecha_cell
                    venue_span = fecha_cell.find("span", class_="ellipsis")
                    if venue_span:
                        venue = venue_span.get("title") or venue_span.get_text(strip=True) or None

                if fecha_real is None:
                    # Fallback: parse the visible text (GMT+2)
                    raw = fecha_cell.get_text(separator=" ", strip=True)
                    fecha_real = _parse_datetime_gmt2(raw.split("\n")[0].strip())

            # Scores from col 3 (colstyle-parciales)
            home_sets: int | None = None
            away_sets: int | None = None
            marcadores: list[dict] = []
            if len(cells) > 3:
                home_sets, away_sets, marcadores = _parse_parciales_cell(cells[3])

            matches.append({
                "match_id":   match_id,
                "home_name":  home_name,
                "away_name":  away_name,
                "home_tid":   home_tid,
                "away_tid":   away_tid,
                "fecha_real": fecha_real,
                "venue":      venue,
                "home_sets":  home_sets,
                "away_sets":  away_sets,
                "marcadores": marcadores,
            })

    return matches


def parse_match_detail(html: str) -> dict:
    """Parse /tournament/{TID}/match/{MID}/results for venue + set scores.

    Returns empty dict if the match hasn't been played yet.
    """
    soup = BeautifulSoup(html, "html.parser")
    result: dict = {}

    summary = soup.find(id="match-summary") or soup.find(class_="match-summary")
    if summary:
        venue_el = summary.find(class_=re.compile(r"venue|location|pabellon", re.I))
        if venue_el:
            result["venue"] = venue_el.get_text(strip=True)

    partials = soup.find("table", class_="match-partials")
    if partials:
        marcadores = []
        for i, tr in enumerate(partials.find_all("tr"), start=1):
            cells = tr.find_all("td")
            if len(cells) >= 2:
                local = _int(cells[0].get_text(strip=True))
                visitante = _int(cells[1].get_text(strip=True))
                if local > 0 or visitante > 0:
                    marcadores.append({"set": i, "local": local, "visitante": visitante})
        if marcadores:
            result["marcadores"] = marcadores

    return result
