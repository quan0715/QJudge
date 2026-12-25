import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("contests", "0018_practice_retake_policy"),
    ]

    operations = [
        migrations.AddField(
            model_name="gradeappealmessage",
            name="grade_change",
            field=models.JSONField(editable=False, null=True),
        ),
        migrations.CreateModel(
            name="SubmittedAnswer",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("submitted_at", models.DateTimeField()),
                ("data", models.JSONField(editable=False)),
                (
                    "exam_answer",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="submissions",
                        to="contests.examanswer",
                    ),
                ),
            ],
            options={
                "ordering": ["-id"],
            },
        ),
    ]
