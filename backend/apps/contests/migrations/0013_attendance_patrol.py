from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0012_merge_feedback_and_domains")]
    operations = [
        migrations.AddField(
            model_name="contest", name="attendance_patrol",
            field=models.BooleanField(default=False),
        ),
    ]
