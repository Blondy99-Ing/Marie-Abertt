"""Schéma 4.3 : profils horaires réutilisables par programme et modalités par créneau."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0003_calendar_profiles.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    dependencies = [("tenant", "0002_effective_date")]
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
