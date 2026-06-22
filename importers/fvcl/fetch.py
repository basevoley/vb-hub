"""HTTP client for fvcl.es (Clupik/Leverade platform).

All pages are plain GET requests returning UTF-8 HTML.
A shared httpx.Client should be passed in per-sync-run for connection reuse.
"""

from __future__ import annotations

import time

import httpx

from .config import BASE_URL, REQUEST_DELAY_SECONDS

_RETRY_DELAYS = [0, 2, 5]


def _get(path: str, session: httpx.Client) -> str:
    url = BASE_URL + path
    last_exc: Exception | None = None
    for delay in _RETRY_DELAYS:
        if delay:
            time.sleep(delay)
        time.sleep(REQUEST_DELAY_SECONDS)
        try:
            resp = session.get(url, timeout=20, follow_redirects=True)
            resp.raise_for_status()
            return resp.text
        except (httpx.HTTPError, httpx.TimeoutException, httpx.RemoteProtocolError) as exc:
            last_exc = exc
    raise last_exc  # type: ignore[misc]


def fetch_tournaments_page(session: httpx.Client) -> str:
    return _get("/es/tournaments", session)


def fetch_tournament_ranking_index(tid: int, session: httpx.Client) -> str:
    """Fetch /es/tournament/{TID}/ranking — follows redirect to first group."""
    return _get(f"/es/tournament/{tid}/ranking", session)


def fetch_group_standings(tid: int, gid: int, session: httpx.Client) -> str:
    return _get(f"/es/tournament/{tid}/ranking/{gid}", session)


def fetch_group_calendar(tid: int, gid: int, session: httpx.Client) -> str:
    """/all returns every round without pagination."""
    return _get(f"/es/tournament/{tid}/calendar/{gid}/all", session)


def fetch_match_detail(tid: int, mid: int, session: httpx.Client) -> str:
    return _get(f"/es/tournament/{tid}/match/{mid}/results", session)
