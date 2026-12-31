from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("control", "0001_schema_4_1")]

    operations = [
        migrations.RunSQL(
            "ALTER TABLE tenant_branding ADD COLUMN IF NOT EXISTS login_background_asset_key varchar(512)",
            "ALTER TABLE tenant_branding DROP COLUMN IF EXISTS login_background_asset_key",
        ),
    ]
