from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0016_automatic_coding_results"),
        ("submissions", "0005_archive_coding_submissions"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.AddField(
            model_name="examevent", name="archived_attempt_id",
            field=models.UUIDField(null=True, editable=False),
        ),
        migrations.CreateModel(
            name="CodingRetake",
            fields=[
                ("attempt_id", models.UUIDField(editable=False, primary_key=True, serialize=False)),
                ("granted_at", models.DateTimeField(auto_now_add=True)),
                ("started_at", models.DateTimeField()),
                ("submitted_at", models.DateTimeField()),
                ("submit_reason", models.TextField(blank=True)),
                ("violation_count", models.IntegerField()),
                ("granted_by", models.ForeignKey(null=True, on_delete=models.SET_NULL,
                                                 related_name="+", to=settings.AUTH_USER_MODEL)),
                ("participant", models.ForeignKey(on_delete=models.CASCADE, related_name="retakes",
                                                  to="contests.contestparticipant")),
            ],
        ),
    ]
