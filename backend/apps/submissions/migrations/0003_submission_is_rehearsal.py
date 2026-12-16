from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("submissions", "0002_current_baseline")]

    operations = [
        migrations.AddField(
            model_name="submission",
            name="is_rehearsal",
            field=models.BooleanField(default=False, db_default=False),
        ),
    ]
