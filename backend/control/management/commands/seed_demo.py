import uuid
from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.db import connections, transaction

from control import tenancy
from control.models import Tenant
from eduplan_solver.pipeline import seed


class Command(BaseCommand):
    help = "Charge le jeu fictif Marie-Albert dans un client vide."

    def add_arguments(self, p):
        p.add_argument("slug")
        p.add_argument("--shift", type=int, default=None, help="décalage en semaines ; par défaut, la période commence après aujourd'hui")

        p.add_argument("--brute", action="store_true", help="avec les blocages de l'écran Diagnostic")

    def handle(self, slug, shift=None, brute=False, **_):
        if shift is None:  # une séance passée ne se publie pas (RG-20)
            shift = max(0, (date.today() - date(2026, 11, 2)).days // 7 + 1)
        t = Tenant.objects.get(slug=slug, status="ready")
        with tenancy.use(tenancy.context_for(t)) as ctx, transaction.atomic(using=ctx.alias), connections[ctx.alias].cursor() as cur:
            cur.execute("SELECT EXISTS (SELECT 1 FROM teachers)")
            if cur.fetchone()[0]:
                raise CommandError("Ce client contient déjà des données.")
            seed(cur, uuid.UUID(int=0), base=False, shift_weeks=shift, resolved=not brute)
        self.stdout.write("ok")
