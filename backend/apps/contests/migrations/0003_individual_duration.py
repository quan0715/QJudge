from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0002_current_baseline")]

    operations = [
        migrations.AddField(
            model_name="contest",
            name="individual_duration_minutes",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
    ]
