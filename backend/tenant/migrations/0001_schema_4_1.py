"""Schéma de référence 4.1, copié tel quel depuis docs/conception/sql et figé ici."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0001_schema_4_1.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
