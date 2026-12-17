from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0015_instruction_language"),
        ("question_bank", "0004_contest_question_translation"),
    ]
    operations = [
        migrations.AlterField(
            model_name="contestquestiontranslation", name="binding",
            field=models.ForeignKey("question_bank.contestquestionbinding", on_delete=models.CASCADE,
                                    related_name="translations", null=True),
        ),
        migrations.AddField(
            model_name="contestquestiontranslation", name="contest",
            field=models.ForeignKey("contests.contest", on_delete=models.CASCADE,
                                    related_name="translations", null=True),
        ),
        migrations.AddConstraint(
            model_name="contestquestiontranslation",
            constraint=models.UniqueConstraint(fields=["contest", "language"], name="contest_instruction_locale"),
        ),
        migrations.AddConstraint(
            model_name="contestquestiontranslation",
            constraint=models.CheckConstraint(
                condition=models.Q(binding__isnull=True, contest__isnull=False)
                | models.Q(binding__isnull=False, contest__isnull=True),
                name="contest_translation_one_owner",
            ),
        ),
    ]
