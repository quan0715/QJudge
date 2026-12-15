from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0008_attendance_proctor_only"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.AddField(
            model_name="contest", name="restrict_students", field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="contest", name="assigned_students",
            field=models.ManyToManyField(blank=True, related_name="assigned_exams", to=settings.AUTH_USER_MODEL),
        ),
    ]
