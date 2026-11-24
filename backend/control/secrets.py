"""Coffre de secrets. Développement : un fichier par référence. Production : remplacer par un vrai coffre, même interface."""
import os
import re
import secrets as rnd

from django.conf import settings


def _path(ref: str) -> str:
    if not re.fullmatch(r"file:[a-z0-9_]{1,80}", ref):
        raise ValueError("référence de secret invalide")
    return os.path.join(settings.SECRETS_DIR, ref[5:])


def read(ref: str) -> str:
    with open(_path(ref), encoding="utf-8") as f:
        return f.read()


def ensure(ref: str) -> str:
    """Crée le secret s'il n'existe pas ; ne le remplace jamais."""
    try:
        fd = os.open(_path(ref), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        return read(ref)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(rnd.token_urlsafe(32))
    return read(ref)
