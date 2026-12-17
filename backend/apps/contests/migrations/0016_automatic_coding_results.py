from django.db import migrations, models
from django.utils import timezone


def preserve_closed_exams(apps, schema_editor):
    # Never release an old withheld grade or mail old attempts at upgrade.
    contests = apps.get_model("contests", "Contest").objects.using(schema_editor.connection.alias)
    contests.filter(
        status="published", contest_type="coding", individual_duration_minutes__isnull=True,
        end_time__lte=timezone.now(),
    ).update(legacy_manual_results=True)


class Migration(migrations.Migration):
    dependencies = [("contests", "0015_instruction_language")]
    operations = [
        migrations.AddField(
            model_name="contest", name="legacy_manual_results",
            field=models.BooleanField(default=False, db_default=False, editable=False),
        ),
        migrations.AddField(
            model_name="contestparticipant", name="pending_report_hash",
            field=models.CharField(max_length=64, null=True, editable=False),
        ),
        migrations.RunPython(preserve_closed_exams, migrations.RunPython.noop),
    ]
