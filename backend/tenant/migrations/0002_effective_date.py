"""Schéma 4.2 : date d'effet des campagnes et volume déjà assuré."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0002_effective_date.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    dependencies = [("tenant", "0001_schema_4_1")]
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
