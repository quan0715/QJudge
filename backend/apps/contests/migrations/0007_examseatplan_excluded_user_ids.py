from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0006_merge_seating_and_student_start")]
    operations = [
        migrations.AddField("examseatplan", "excluded_user_ids", models.JSONField(default=list, blank=True)),
    ]
