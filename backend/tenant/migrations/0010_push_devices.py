"""Téléphones à prévenir quand l'application est fermée."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0010_push_devices.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    dependencies = [("tenant", "0009_teacher_services")]
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
