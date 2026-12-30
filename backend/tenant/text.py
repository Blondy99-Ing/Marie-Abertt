"""Comparer et abréger des libellés saisis à la main."""
import re
import unicodedata

SMALL = {"de", "du", "des", "la", "le", "les", "et", "en", "a", "au", "aux", "d", "l", "un", "une", "pour", "par", "sur", "the", "of", "and", "to", "in"}


def norm(s: str) -> str:
    """Sans accent, casse ni ponctuation : « Bâtiment  A » et « batiment a » se valent."""
    s = unicodedata.normalize("NFKD", s.replace("œ", "oe").replace("Œ", "OE"))
    return " ".join(re.sub(r"[^0-9a-z]+", " ", "".join(c for c in s if not unicodedata.combining(c)).casefold()).split())


def short_code(name: str, taken: set, default="X") -> str:
    """Sigle lisible et libre : « Programmation orientée objet » → POO, « Mathématiques 2 » → MATH2. `taken` est en minuscules et complété."""
    words = [w for w in norm(name).split() if w not in SMALL]
    text = [w for w in words if not w.isdigit()]
    base = (text[0][:4] if len(text) == 1 else "".join(w[0] for w in text[:6])) + "".join(w for w in words if w.isdigit())[:4]
    base = base.upper() or default
    code, n = base, 2
    while code.lower() in taken:
        code, n = f"{base}-{n}", n + 1
    taken.add(code.lower())
    return code
