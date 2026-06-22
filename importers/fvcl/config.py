from __future__ import annotations

import unicodedata

BASE_URL = "https://fvcl.es"
SEASON = "2025/2026"
REQUEST_DELAY_SECONDS = 1.5

# Canonical DB categoria nombres, keyed by accent-stripped Clupik page label
_CATEGORIA_MAP: dict[str, str] = {
    "Junior":   "Junior",
    "Juvenil":  "Juvenil",
    "Senior":   "Senior",
    "Cadete":   "Cadete",
    "Infantil": "Infantil",
    "Alevin":   "Alevin",
    "Benjamin": "Benjamin",
}



def _strip_accents(s: str) -> str:
    return unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().strip()


def normalise_categoria(raw: str) -> str | None:
    """Map a Clupik page categoria label to the canonical DB categorias.nombre.

    Uses accent-stripping so Alevín/Benjamín/etc. map correctly regardless of
    Unicode variant. Returns None for unrecognised values.
    """
    return _CATEGORIA_MAP.get(_strip_accents(raw.strip()))


def infer_tipo_competicion(nombre: str, categoria_raw: str | None = None) -> str:
    """Return 'Liga' or 'Torneo' based on the tournament name and categoria.

    Rules (in order):
      - Starts with 'Liga', 'CRE', or contains 'División' → Liga
      - Starts with 'Copa' → Torneo
      - Starts with 'Campeonato' + categoria Junior → Torneo (knockout event)
      - Starts with 'Campeonato' + any other categoria → Liga (season-long CRE)
      - Fallback → Torneo
    """
    n = nombre.strip()
    if n.startswith(("Liga", "CRE")) or "División" in n:
        return "Liga"
    if n.startswith("Copa"):
        return "Torneo"
    if n.startswith("Campeonato"):
        return "Torneo" if categoria_raw == "Junior" else "Liga"
    return "Torneo"


def infer_categoria_from_group_label(label: str) -> str | None:
    """Extract a canonical categoria nombre from a Copa group label.

    Copa group labels are formatted as '{Categoria} {suffix}', e.g.
    'Senior 2DM', 'Junior CJRM'.  The leading word is the categoria.
    Returns None if the leading word is not a recognised categoria.
    """
    first_word = label.strip().split()[0] if label.strip() else ""
    return normalise_categoria(first_word)


def infer_genero_from_group_label(label: str) -> str | None:
    """Extract genero from a Copa group label using multiple strategies.

    Strategies tried in order per token:
    1. Explicit word: token is 'masculino' or 'femenino' (accent-insensitive)
    2. Standalone letter: token is exactly 'M' or 'F'
    3. All-caps abbreviation ending in M/F: token is fully uppercase/alphanumeric
       (e.g. CRECM, CJRM, CRIM, 2DM, CJRF, CREF, CRIF, CREAM, CREBF)
       The last character encodes sex; earlier chars identify category/round.

    Returns None if no signal found in any token.
    """
    for token in label.strip().split():
        t = _strip_accents(token).upper()
        if t == "MASCULINO":
            return "Masculino"
        if t == "FEMENINO":
            return "Femenino"
        if t == "M":
            return "Masculino"
        if t == "F":
            return "Femenino"
        # All-caps abbreviation (letters + digits, at least 2 chars, fully uppercase)
        if len(t) >= 2 and t == token.upper() and (t[-1] == "M" or t[-1] == "F"):
            return "Masculino" if t[-1] == "M" else "Femenino"
    return None
