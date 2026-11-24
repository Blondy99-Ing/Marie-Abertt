from django.db import transaction
from rest_framework.views import APIView

from control.errors import Problem
from control.tenancy import current

from .models import TenantAuditEvent
from .perms import Access


class TenantView(APIView):
    """Chaque requête s'exécute dans une transaction de la base du client ; une erreur l'annule."""

    def dispatch(self, request, *args, **kwargs):
        with transaction.atomic(using=current().alias):
            return super().dispatch(request, *args, **kwargs)

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.access = Access(request.user.id) if request.user else None


def audit(request, action: str, subject_kind: str, subject=None, /, **details) -> None:
    TenantAuditEvent.objects.create(actor_user_id=request.user.id if request.user else None, action=action, subject_type=subject_kind, subject_id=subject, details=details)


def get(model, pk, label="Élément"):
    o = model.objects.filter(pk=pk).first()
    if o is None:
        raise Problem(404, "not_found", f"{label} inconnu.")
    return o


def locked(model, pk, label="Élément"):
    o = model.objects.select_for_update().filter(pk=pk).first()
    if o is None:
        raise Problem(404, "not_found", f"{label} inconnu.")
    return o


def on_commit(fn) -> None:
    transaction.on_commit(fn, using=current().alias)
