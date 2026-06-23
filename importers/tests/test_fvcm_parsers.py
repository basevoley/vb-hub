"""
Tests for fvcm.parse_group and fvcm.parse_final.

Fixtures are real HTML pages saved from the FVCM site:
  comp_158 — group phase (Liga Júnior Femenina, 6 teams, 10 jornadas)
  comp_199 — round-robin final (cumulative calendar layout, group-phase HTML)
  comp_207 — bracket final (cm-static tables)

No network calls; all tests read from tests/fixtures/.
"""
from __future__ import annotations
import datetime
from pathlib import Path
import pytest

from fvcm.parse_group import parse_calendar, parse_results
from fvcm.parse_final import parse_final_calendar, parse_final_results

FIXTURES = Path(__file__).parent / "fixtures"


def _load(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


# ── helpers ──────────────────────────────────────────────────────────────────

def _round_counts(matches: list[dict]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for m in matches:
        counts[m["round"]] = counts.get(m["round"], 0) + 1
    return counts


# ── Group phase: comp 158 ─────────────────────────────────────────────────────

class TestGroupPhaseCalendar:
    def setup_method(self):
        self.matches = parse_calendar(_load("comp_158_cal.html"))

    def test_total_count(self):
        assert len(self.matches) == 30

    def test_jornadas_each_have_correct_count(self):
        counts = _round_counts(self.matches)
        assert len(counts) == 10
        assert all(v == 3 for v in counts.values())

    def test_no_duplicate_keys(self):
        keys = [(m["round"], m["match_number"]) for m in self.matches]
        assert len(keys) == len(set(keys))

    def test_jornada_1_first_match(self):
        m = self.matches[0]
        assert m["round"] == "Jornada 1"
        assert m["match_number"] == 1
        assert m["home_team"] == "Voley Guada"
        assert m["away_team"] == "ADV Miguelturra"
        assert m["match_date"] == datetime.date(2025, 11, 22)
        assert m["match_time"] == datetime.time(18, 0)

    def test_all_matches_have_teams(self):
        assert all(m["home_team"] and m["away_team"] for m in self.matches)


class TestGroupPhaseResults:
    def setup_method(self):
        self.standings, self.results = parse_results(_load("comp_158_res.html"))

    def test_match_count(self):
        assert len(self.results) == 30

    def test_standings_count(self):
        assert len(self.standings) == 6

    def test_all_played(self):
        assert all(m["home_sets"] is not None for m in self.results)

    def test_first_match_scores(self):
        m = self.results[0]
        assert m["round"] == "Jornada 1"
        assert m["match_number"] == 1
        assert m["home_sets"] == 3
        assert m["away_sets"] == 1
        assert len(m["marcadores"]) == 4

    def test_marcadores_structure(self):
        for m in self.results:
            for s in m["marcadores"]:
                assert "set" in s and "local" in s and "visitante" in s

    def test_standings_fields(self):
        s = self.standings[0]
        for field in ("position", "team_name", "played", "wins_3pts", "wins_2pts",
                      "losses_1pt", "losses_0pts", "sets_for", "sets_against",
                      "points_for", "points_against", "competition_points"):
            assert field in s

    def test_standings_first_place(self):
        first = next(s for s in self.standings if s["position"] == 1)
        assert first["team_name"] == "ADEVA (AB)"
        assert first["played"] == 10


# ── Round-robin final: comp 199 ───────────────────────────────────────────────

class TestRoundRobinFinalCalendar:
    """
    Cumulative layout: each outer <table caption='Jornada N'> contains all
    matches from jornada N onwards. The parser must split on sub-header rows
    and deduplicate to produce exactly one entry per (round, match_number).
    """
    def setup_method(self):
        self.matches = parse_calendar(_load("comp_199_cal.html"))

    def test_total_count(self):
        assert len(self.matches) == 15

    def test_five_jornadas_three_matches_each(self):
        counts = _round_counts(self.matches)
        assert counts == {
            "Jornada 1": 3,
            "Jornada 2": 3,
            "Jornada 3": 3,
            "Jornada 4": 3,
            "Jornada 5": 3,
        }

    def test_no_duplicate_keys(self):
        keys = [(m["round"], m["match_number"]) for m in self.matches]
        assert len(keys) == len(set(keys))

    def test_jornada_1_first_match(self):
        m = next(x for x in self.matches if x["round"] == "Jornada 1" and x["match_number"] == 1)
        assert m["home_team"] == "CV Iniesta"
        assert m["away_team"] == "Salesianos M\udce1 Auxiliadora (Gu)" or "Salesianos" in m["away_team"]

    def test_jornada_2_different_matchups_from_jornada_1(self):
        j1 = {(m["home_team"], m["away_team"]) for m in self.matches if m["round"] == "Jornada 1"}
        j2 = {(m["home_team"], m["away_team"]) for m in self.matches if m["round"] == "Jornada 2"}
        assert j1 != j2


class TestRoundRobinFinalResultsHTMLFormat:
    def test_parse_final_results_returns_empty(self):
        """This competition uses group-phase HTML — cm-static parser must return nothing."""
        res = parse_final_results(_load("comp_199_res.html"))
        assert res == []

    def test_parse_results_returns_matches_and_standings(self):
        standings, results = parse_results(_load("comp_199_res.html"))
        assert len(results) == 15
        assert len(standings) == 6

    def test_results_have_scores(self):
        _, results = parse_results(_load("comp_199_res.html"))
        assert all(m["home_sets"] is not None for m in results)

    def test_results_split_across_five_jornadas(self):
        _, results = parse_results(_load("comp_199_res.html"))
        counts = _round_counts(results)
        assert counts == {
            "Jornada 1": 3,
            "Jornada 2": 3,
            "Jornada 3": 3,
            "Jornada 4": 3,
            "Jornada 5": 3,
        }

    def test_jornada_1_match_1_score(self):
        _, results = parse_results(_load("comp_199_res.html"))
        m = next(x for x in results if x["round"] == "Jornada 1" and x["match_number"] == 1)
        assert m["home_sets"] == 0
        assert m["away_sets"] == 3
        assert len(m["marcadores"]) == 3


# ── Bracket final: comp 207 ───────────────────────────────────────────────────

class TestBracketFinalResults:
    def setup_method(self):
        self.results = parse_final_results(_load("comp_207_res.html"))

    def test_returns_matches(self):
        assert len(self.results) == 28

    def test_first_match_fields(self):
        m = self.results[0]
        assert m["match_number"] == 1
        assert m["home_team"] == "CV La Roda 1"
        assert m["away_team"] == "Salesianos Gu"
        assert m["match_date"] == datetime.date(2026, 2, 22)
        assert m["match_time"] == datetime.time(12, 30)
        assert m["home_sets"] == 0
        assert m["away_sets"] == 3
        assert len(m["marcadores"]) == 3

    def test_all_have_venue(self):
        assert all(m["venue"] for m in self.results)

    def test_all_have_date_and_time(self):
        assert all(m["match_date"] and m["match_time"] for m in self.results)

    def test_rounds_are_bracket_labels(self):
        rounds = {m["round"] for m in self.results}
        assert any("FINAL" in r.upper() or "OCTAVO" in r.upper() or "CUARTO" in r.upper()
                   for r in rounds)


class TestBracketFinalCalendarEmpty:
    def test_parse_final_calendar_returns_empty_for_cm_static(self):
        """Bracket calendar uses cm-static tables; parse_calendar finds no competiciones tables."""
        cal = parse_final_calendar(_load("comp_207_cal.html"))
        assert cal == []
