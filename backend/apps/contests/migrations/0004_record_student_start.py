from django.db import migrations, models
from django.db.models import Exists, OuterRef, Q


def snapshot_attempts(apps, schema_editor):
    db = schema_editor.connection.alias
    participants = apps.get_model("contests", "ContestParticipant")
    members = apps.get_model("classrooms", "ClassroomMember")
    assistants = members.objects.using(db).filter(
        classroom__classroom_contests__contest_id=OuterRef("contest_id"),
        user_id=OuterRef("user_id"), role="ta",
    )
    bindings = apps.get_model("classrooms", "ClassroomContest")
    owned = bindings.objects.using(db).filter(
        contest_id=OuterRef("contest_id"), classroom__owner_id=OuterRef("user_id"),
    )
    attempts = participants.objects.using(db).filter(
        Q(started_at__isnull=False) | ~Q(exam_status="not_started")
    )
    staff = attempts.filter(Q(user__is_staff=True) | Q(user__is_superuser=True) | Exists(assistants) | Exists(owned))
    staff.update(started_as_student=False)
    attempts.filter(started_as_student=None).update(started_as_student=True)


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0003_individual_duration"),
        ("classrooms", "0002_current_baseline"),
    ]
    operations = [
        migrations.AddField(
            model_name="contestparticipant", name="started_as_student",
            field=models.BooleanField(null=True, editable=False),
        ),
        migrations.RunPython(snapshot_attempts, migrations.RunPython.noop),
    ]
