from django.core.management.base import BaseCommand

from control import provisioning
from control.models import Tenant


class Command(BaseCommand):
    help = "Applique les migrations à chaque base cliente, une par une. S'arrête à la première erreur."

    def handle(self, **_):
        for t in Tenant.objects.filter(status__in=["ready", "suspended"]).order_by("created_at"):
            provisioning.migrate(t)
            self.stdout.write(f"{t.slug} : ok")
