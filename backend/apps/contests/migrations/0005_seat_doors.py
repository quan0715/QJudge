from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0004_exam_seating")]
    operations = [
        migrations.AddField("examseatplan", "doors", models.JSONField(default=dict, blank=True)),
    ]
