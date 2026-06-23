from bs4 import BeautifulSoup
from datetime import datetime


def parse_calendar(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    seen_keys: set[tuple] = set()
    matches = []
    for table in soup.find_all("table", class_="competiciones"):
        caption = table.find("caption")
        base_round = caption.get_text(strip=True) if caption else "Unknown"
        current_round = base_round
        sub_jornada = 0

        for row in table.find_all("tr"):
            tds = row.find_all("td")
            # All-<th> row = sub-header separator in cumulative final-phase tables
            if not tds and row.find_all("th"):
                if sub_jornada > 0:
                    current_round = _advance_round(base_round, sub_jornada)
                sub_jornada += 1
                continue
            if len(tds) < 5:
                continue
            match_num_str = tds[0].get_text(strip=True)
            if not match_num_str.isdigit():
                continue
            key = (current_round, int(match_num_str))
            if key in seen_keys:
                continue
            seen_keys.add(key)
            teams = tds[1].get_text(strip=True)
            home, away = _split_teams(teams)
            matches.append({
                "round":        current_round,
                "match_number": int(match_num_str),
                "home_team":    home,
                "away_team":    away,
                "match_date":   _parse_date(tds[2].get_text(strip=True)),
                "match_time":   _parse_time(tds[3].get_text(strip=True)),
                "venue":        tds[4].get_text(strip=True) or None,
            })
    return matches


def _advance_round(base_round: str, offset: int) -> str:
    import re as _re
    m = _re.match(r'^(Jornada\s*)(\d+)(.*)$', base_round)
    if m:
        return f"{m.group(1)}{int(m.group(2)) + offset}{m.group(3)}"
    return f"{base_round} ({offset})"


def parse_results(html: str) -> tuple[list[dict], list[dict]]:
    soup = BeautifulSoup(html, "html.parser")
    return _parse_standings(soup), _parse_result_tables(soup)


def _parse_standings(soup) -> list[dict]:
    table = soup.find("table", class_="clasificacion")
    if not table:
        return []

    # Two known layouts:
    #   Standard (13 cols): pos, team, J, G3, G2, P1, P0, N, S+, S-, T+, T-, P
    #   Interprovincial (15 cols): pos, team, J, G, P, N, S+, S+Corr, S-, S-Corr, T+, T+Corr, T-, T-Corr, P
    # Detect by column count; float values appear in Corregido columns → int(float(...))

    rows = []
    for row in table.find_all("tr"):
        cells = row.find_all("td")
        if len(cells) == 13:
            rows.append({
                "position":           int(cells[0].get_text(strip=True)),
                "team_name":          cells[1].get_text(strip=True),
                "played":             int(cells[2].get_text(strip=True)),
                "wins_3pts":          int(cells[3].get_text(strip=True)),
                "wins_2pts":          int(cells[4].get_text(strip=True)),
                "losses_1pt":         int(cells[5].get_text(strip=True)),
                "losses_0pts":        int(cells[6].get_text(strip=True)),
                "forfeits":           int(cells[7].get_text(strip=True)),
                "sets_for":           int(cells[8].get_text(strip=True)),
                "sets_against":       int(cells[9].get_text(strip=True)),
                "points_for":         int(cells[10].get_text(strip=True)),
                "points_against":     int(cells[11].get_text(strip=True)),
                "competition_points": int(cells[12].get_text(strip=True)),
            })
        elif len(cells) == 11:
            # Simplified layout: pos, team, J, G, P, N, S+, S-, T+, T-, P
            rows.append({
                "position":           int(cells[0].get_text(strip=True)),
                "team_name":          cells[1].get_text(strip=True),
                "played":             int(cells[2].get_text(strip=True)),
                "wins_3pts":          int(cells[3].get_text(strip=True)),
                "wins_2pts":          0,
                "losses_1pt":         int(cells[4].get_text(strip=True)),
                "losses_0pts":        0,
                "forfeits":           int(cells[5].get_text(strip=True)),
                "sets_for":           int(cells[6].get_text(strip=True)),
                "sets_against":       int(cells[7].get_text(strip=True)),
                "points_for":         int(cells[8].get_text(strip=True)),
                "points_against":     int(cells[9].get_text(strip=True)),
                "competition_points": int(cells[10].get_text(strip=True)),
            })
        elif len(cells) == 15:
            # Interprovincial layout: G and P are total wins/losses (no 3pts/2pts split)
            rows.append({
                "position":           int(cells[0].get_text(strip=True)),
                "team_name":          cells[1].get_text(strip=True),
                "played":             int(cells[2].get_text(strip=True)),
                "wins_3pts":          int(cells[3].get_text(strip=True)),
                "wins_2pts":          0,
                "losses_1pt":         int(cells[4].get_text(strip=True)),
                "losses_0pts":        0,
                "forfeits":           int(cells[5].get_text(strip=True)),
                "sets_for":           int(float(cells[7].get_text(strip=True))),
                "sets_against":       int(float(cells[9].get_text(strip=True))),
                "points_for":         int(float(cells[11].get_text(strip=True))),
                "points_against":     int(float(cells[13].get_text(strip=True))),
                "competition_points": int(cells[14].get_text(strip=True)),
            })
    return rows


def _parse_result_tables(soup) -> list[dict]:
    matches = []
    for table in soup.find_all("table", class_="competiciones"):
        caption = table.find("caption")
        round_name = caption.get_text(strip=True) if caption else "Unknown"
        for row in table.find_all("tr"):
            if "borde-none" in (row.get("class") or []):
                continue
            cells = row.find_all("td")
            if len(cells) < 4:
                continue
            home, away = _split_teams(cells[1].get_text(strip=True))
            result = cells[2].get_text(strip=True)
            tanteo  = cells[3].get_text(strip=True)
            home_sets, away_sets, marcadores = _parse_result(result, tanteo)
            matches.append({
                "round":        round_name,
                "match_number": int(cells[0].get_text(strip=True)),
                "home_team":    home,
                "away_team":    away,
                "home_sets":    home_sets,
                "away_sets":    away_sets,
                "marcadores":   marcadores,
            })
    return matches


def _parse_result(result_text: str, tanteo_text: str):
    """Returns (home_sets, away_sets, marcadores). Unplayed → (None, None, [])."""
    tanteo_text = tanteo_text.strip()
    if not tanteo_text:
        return None, None, []
    h, a = result_text.split("-", 1)
    marcadores = []
    for i, s in enumerate(tanteo_text.split("/"), start=1):
        lp, vp = s.strip().split("-", 1)
        marcadores.append({"set": i, "local": int(lp), "visitante": int(vp)})
    return int(h), int(a), marcadores


def _split_teams(text: str) -> tuple[str, str]:
    parts = text.split(" - ", 1)
    return parts[0].strip(), (parts[1].strip() if len(parts) == 2 else "")


def _parse_date(s: str):
    try:
        return datetime.strptime(s, "%d-%m-%Y").date()
    except ValueError:
        return None


def _parse_time(s: str):
    try:
        return datetime.strptime(s, "%H:%M").time()
    except ValueError:
        return None
