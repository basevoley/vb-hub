"""Abstract base class and shared result type for all federation importers."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class SyncResult:
    """Counts reported by each sync tier."""

    inserted: int = 0
    updated: int = 0
    errors: int = 0

    def __add__(self, other: SyncResult) -> SyncResult:
        return SyncResult(
            inserted=self.inserted + other.inserted,
            updated=self.updated + other.updated,
            errors=self.errors + other.errors,
        )

    def __repr__(self) -> str:
        return (
            f"SyncResult(inserted={self.inserted}, "
            f"updated={self.updated}, errors={self.errors})"
        )


class FederationImporter(ABC):
    """Contract that every federation importer must satisfy.

    Importers are instantiated with whatever federation-specific config they
    need (API base URL, credentials, target temporada, etc.) and then driven
    by calling the four sync tiers in order:

        importer.sync_temporada()      # once per season / on demand
        importer.sync_calendario()     # weekly
        importer.sync_resultados()     # every 2 hours during season
        importer.sync_clasificaciones() # after sync_resultados
    """

    @abstractmethod
    def sync_temporada(self) -> SyncResult:
        """Sync the competition hierarchy: federacion, temporada, categorias,
        clubs, competiciones, fases, grupos.

        Typically slow — run once per season or on manual trigger.
        """
        ...

    @abstractmethod
    def sync_calendario(self) -> SyncResult:
        """Sync jornadas and the fixture schedule (partido rows, no scores yet).

        Run weekly or whenever a new jornada is published.
        """
        ...

    @abstractmethod
    def sync_resultados(self) -> SyncResult:
        """Sync match results: sets_local, sets_visitante, marcadores, estado.

        Run every 2 hours during the active season.
        """
        ...

    @abstractmethod
    def sync_clasificaciones(self) -> SyncResult:
        """Refresh the standings cache (clasificaciones table).

        Run immediately after sync_resultados completes.
        """
        ...
