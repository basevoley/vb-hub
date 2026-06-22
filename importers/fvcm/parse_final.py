from bs4 import BeautifulSoup
from datetime import datetime
from .parse_group import _split_teams, _parse_result, parse_calendar


def parse_final_calendar(html: str) -> list[dict]:
    return parse_calendar(html)


def parse_final_results(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    matches = []
    for table in soup.find_all("table", class_="cm-static"):
        caption = table.find("caption")
        round_name = caption.get_text(strip=True) if caption else "Unknown"
        for row in table.find_all("tr"):
            cells = row.find_all("td")
            if len(cells) < 5:
                continue
            match_num = int(cells[0].get_text(strip=True))
            match_date, match_time = _parse_datetime_cell(cells[1].get_text(strip=True))
            raw = cells[2].get_text(separator="|", strip=True)
            teams_part, *venue_parts = raw.split("|")
            home, away = _split_teams(teams_part)
            venue = venue_parts[0].strip() if venue_parts else None
            home_sets, away_sets, marcadores = _parse_result(
                cells[3].get_text(strip=True),
                cells[4].get_text(strip=True),
            )
            matches.append({
                "round":        round_name,
                "match_number": match_num,
                "home_team":    home,
                "away_team":    away,
                "match_date":   match_date,
                "match_time":   match_time,
                "venue":        venue,
                "home_sets":    home_sets,
                "away_sets":    away_sets,
                "marcadores":   marcadores,
            })
    return matches


def _parse_datetime_cell(s: str):
    try:
        dt = datetime.strptime(s, "%d-%m-%Y %H:%M")
        return dt.date(), dt.time()
    except ValueError:
        return None, None
