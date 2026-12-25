from django.db import migrations, models
from django.db.models import Count, OuterRef, Subquery
from django.utils import timezone


def normalize_history(apps, schema_editor):
    alias = schema_editor.connection.alias
    contests = apps.get_model("contests", "Contest").objects.using(alias)
    participants = apps.get_model("contests", "ContestParticipant").objects.using(alias)
    submissions = apps.get_model("submissions", "Submission").objects.using(alias)
    bindings = apps.get_model("question_bank", "ContestQuestionBinding").objects.using(alias)

    closed = contests.filter(
        manual_results=True, contest_type="coding", status="published",
        individual_duration_minutes__isnull=True, end_time__lt=timezone.now(),
    )
    # Only an unambiguous match is safe on independently managed installations.
    matches = bindings.filter(
        contest_id=OuterRef("contest_id"), coding_problem_id=OuterRef("problem_id"),
    ).order_by()
    unique = matches.values("contest_id").annotate(n=Count("pk")).values("n")
    submissions.filter(
        contest_id__in=closed.values("pk"), contest_question_binding_id=None,
        is_rehearsal=False, archived_attempt_id=None,
    ).annotate(match_count=Subquery(unique)).filter(match_count=1).update(
        contest_question_binding_id=Subquery(matches.values("pk")[:1]),
    )
    # Never replay hand-in, generate a receipt, or fabricate a departure time.
    participants.filter(
        contest_id__in=closed.filter(cheat_detection_enabled=False).values("pk"),
        exam_status="in_progress", started_at__isnull=False, started_as_student=True,
        pending_report_hash=None, submit_reason="",
    ).update(exam_status="submitted")


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0020_archive_clarifications"),
        ("submissions", "0005_archive_coding_submissions"),
        ("question_bank", "0005_instruction_translation"),
    ]
    operations = [
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.RenameField("contest", "legacy_manual_results", "manual_results"),
            migrations.AlterField(
                model_name="contest", name="manual_results",
                field=models.BooleanField(
                    db_column="legacy_manual_results", default=False, db_default=False, editable=False,
                ),
            ),
        ]),
        migrations.RunPython(normalize_history, migrations.RunPython.noop),
    ]
