"""Demandes de changement : version de travail, séance d'origine et retrait."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0008_change_requests.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    dependencies = [("tenant", "0007_assignments_permission")]
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
