from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("question_bank", "0003_preserve_exam_assets")]
    operations = [
        migrations.AddField(
            model_name="contestquestionbinding",
            name="source_language",
            field=models.CharField(blank=True, default="", max_length=16),
        ),
        migrations.CreateModel(
            name="ContestQuestionTranslation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("language", models.CharField(max_length=16)),
                ("fields", models.JSONField(default=dict)),
                ("source_hashes", models.JSONField(default=dict)),
                ("manual_fields", models.JSONField(default=list)),
                ("suggestions", models.JSONField(default=dict)),
                ("status", models.CharField(default="idle", max_length=12)),
                ("job_id", models.UUIDField(null=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("binding", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="translations", to="question_bank.contestquestionbinding")),
            ],
            options={"constraints": [models.UniqueConstraint(fields=("binding", "language"), name="contest_question_translation_locale")]},
        ),
    ]
