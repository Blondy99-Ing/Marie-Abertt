import getpass
import os

from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand

from control.models import User


class Command(BaseCommand):
    help = "Crée un Super Admin. Mot de passe demandé, ou lu dans EDUPLAN_ADMIN_PASSWORD."

    def add_arguments(self, p):
        p.add_argument("email")

    def handle(self, email, **_):
        pw = os.environ.get("EDUPLAN_ADMIN_PASSWORD") or getpass.getpass("Mot de passe : ")
        validate_password(pw)
        u, created = User.objects.get_or_create(email_normalized=email.strip().lower())
        u.password_hash, u.is_platform_admin = make_password(pw), True
        u.save()
        self.stdout.write("créé" if created else "mis à jour")
