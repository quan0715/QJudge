from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0007_examseatplan_excluded_user_ids")]
    operations = [
        migrations.AddField(
            model_name="contest",
            name="attendance_proctor_only",
            field=models.BooleanField(default=False),
        ),
    ]
