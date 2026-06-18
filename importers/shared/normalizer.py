"""Club alias resolution with Levenshtein fallback.

Resolution order per call to resolve():
  1. In-memory cache keyed by "fuente:raw_name" — O(1), free after warm-up.
  2. Exact alias lookup via client.resolve_club_alias — one DB round-trip.
  3. Fuzzy Levenshtein match using thefuzz.fuzz.ratio against all known club
     nombres (threshold 85%).  On a fuzzy hit, the alias is saved to DB and
     added to the cache so the fuzzy path only runs once per novel name.

Raises ValueError if none of the three steps resolve the name.
"""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING

from thefuzz import fuzz

if TYPE_CHECKING:
    from .client import SupabaseClient

from .models import ClubAlias

_FUZZY_THRESHOLD = 85


class ClubNormalizer:
    """Resolves raw scraped club names to canonical ``club_id`` UUIDs.

    Parameters
    ----------
    client:
        A connected :class:`~shared.client.SupabaseClient`.
    """

    def __init__(self, client: "SupabaseClient") -> None:
        self._client = client
        # Cache keyed by "fuente:raw_name" → club_id UUID
        self._cache: dict[str, uuid.UUID] = {}
        # Populated lazily on first fuzzy attempt: club_id → nombre
        self._all_clubes: dict[uuid.UUID, str] | None = None

    # ── Public API ────────────────────────────────────────────────────────────

    def resolve(self, raw_name: str, fuente: str) -> uuid.UUID:
        """Return the canonical ``club_id`` for *raw_name* from *fuente*.

        Parameters
        ----------
        raw_name:
            The name exactly as it appears in the source system.
        fuente:
            Federation tag (e.g. ``'fmv'``, ``'favb'``).

        Raises
        ------
        ValueError
            When no match can be found at any resolution level.
        """
        cache_key = f"{fuente}:{raw_name}"

        # 1. In-memory cache
        if cache_key in self._cache:
            return self._cache[cache_key]

        # 2. Exact alias lookup in DB
        club_id = self._client.resolve_club_alias(raw_name, fuente)
        if club_id is not None:
            self._cache[cache_key] = club_id
            return club_id

        # 3. Fuzzy Levenshtein match against all known club nombres
        club_id = self._fuzzy_match(raw_name)
        if club_id is not None:
            # Persist so the fuzzy path is skipped on the next occurrence
            self._client.upsert_club_alias(
                ClubAlias(club_id=club_id, alias=raw_name, fuente=fuente)
            )
            self._cache[cache_key] = club_id
            return club_id

        raise ValueError(
            f"ClubNormalizer: could not resolve {raw_name!r} "
            f"(fuente={fuente!r}) — no alias or fuzzy match above "
            f"threshold {_FUZZY_THRESHOLD}"
        )

    def invalidate_cache(self) -> None:
        """Clear the in-memory cache and force a fresh DB lookup on next resolve."""
        self._cache.clear()
        self._all_clubes = None

    # ── Internals ─────────────────────────────────────────────────────────────

    def _load_all_clubes(self) -> dict[uuid.UUID, str]:
        """Fetch all club names from DB (once per normalizer lifetime)."""
        if self._all_clubes is None:
            rows = self._client.get_all_clubes()
            self._all_clubes = {
                uuid.UUID(str(r["id"])): r["nombre"] for r in rows
            }
        return self._all_clubes

    def _fuzzy_match(self, raw_name: str) -> uuid.UUID | None:
        """Return the best-matching club_id if ratio >= threshold, else None."""
        clubes = self._load_all_clubes()
        best_score = 0
        best_id: uuid.UUID | None = None

        for club_id, nombre in clubes.items():
            score = fuzz.ratio(raw_name, nombre)
            if score > best_score:
                best_score = score
                best_id = club_id

        if best_id is not None and best_score >= _FUZZY_THRESHOLD:
            return best_id
        return None
