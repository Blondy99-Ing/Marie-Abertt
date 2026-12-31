"""Notifications lues, cahier de texte, messagerie, délai d'appel et précision des disponibilités."""
from pathlib import Path

from django.db import migrations

SQL = (Path(__file__).parent / "0009_teacher_services.sql").read_text(encoding="utf-8")


class Migration(migrations.Migration):
    dependencies = [("tenant", "0008_change_requests")]
    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
