"""Erreurs en JSON homogène. Les règles de la base deviennent des réponses lisibles."""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import Error as DbError
from django.db import connections, transaction
from rest_framework.exceptions import AuthenticationFailed, NotAuthenticated
from rest_framework.response import Response
from rest_framework.views import exception_handler

from . import tenancy


class Problem(Exception):
    def __init__(self, status: int, code: str, message: str, details=None):
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


SQL = {
    "23P01": (409, "resource_conflict", "Une ressource est déjà occupée ou indisponible sur ce créneau."),
    "23505": (409, "duplicate", "Cette valeur existe déjà."),
    "23503": (409, "reference", "Référence inconnue, incohérente ou encore utilisée."),
    "23001": (409, "in_use", "Élément encore utilisé."),
    "23514": (422, "constraint", "Valeur refusée par une règle."),
    "23502": (422, "required", "Valeur obligatoire manquante."),
    "42501": (403, "forbidden", "Opération interdite."),
}


def set_rollback() -> None:
    """Annule la transaction du client : la réponse d'erreur est renvoyée normalement, sans rien écrire."""
    ctx = tenancy._current.get()
    if ctx and connections[ctx.alias].in_atomic_block:
        transaction.set_rollback(True, using=ctx.alias)


def handler(exc, context):
    if isinstance(exc, Problem):
        set_rollback()
        return Response({"code": exc.code, "message": exc.message, "details": exc.details}, status=exc.status)
    if isinstance(exc, DjangoValidationError):
        set_rollback()
        return Response({"code": "invalid", "message": " ".join(exc.messages), "details": None}, status=422)
    if isinstance(exc, DbError):
        cause = exc.__cause__
        state = getattr(cause, "sqlstate", None)
        text = cause.diag.message_primary if state else str(exc)
        if state == "P0001":
            set_rollback()
            stale = "périmée" in text
            return Response({"code": "stale" if stale else "rule", "message": text, "details": None}, status=409 if stale else 422)
        if state in SQL:
            set_rollback()
            status, code, message = SQL[state]
            # message de règle écrit par nous, sinon libellé neutre : pas de détail technique vers l'appelant
            if state == "23P01" and text.startswith("Ressource indisponible"):
                message = text
            return Response({"code": code, "message": message, "details": {"constraint": cause.diag.constraint_name}}, status=status)
        if state and state.startswith("22"):
            set_rollback()
            return Response({"code": "invalid", "message": "Valeur invalide.", "details": None}, status=422)
        return None
    r = exception_handler(exc, context)
    if r is not None:
        set_rollback()
        if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
            r.status_code = 401  # même sur une route sans authentification, comme la connexion
        code = {400: "invalid", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 405: "method", 429: "throttled"}.get(r.status_code, "error")
        detail = r.data.get("detail") if isinstance(r.data, dict) else None
        r.data = {"code": code, "message": str(detail) if detail else "Requête invalide.", "details": None if detail else r.data}
    return r
