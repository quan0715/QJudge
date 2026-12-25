import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone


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


def preserve_closed_exams(apps, schema_editor):
    # Never release an old withheld grade or mail old attempts at upgrade.
    contests = apps.get_model("contests", "Contest").objects.using(schema_editor.connection.alias)
    contests.filter(
        status="published", contest_type="coding", individual_duration_minutes__isnull=True,
        end_time__lte=timezone.now(),
    ).update(legacy_manual_results=True)


class Migration(migrations.Migration):

    replaces = [
        ('contests', '0003_individual_duration'),
        ('contests', '0004_exam_seating'),
        ('contests', '0004_record_student_start'),
        ('contests', '0005_seat_doors'),
        ('contests', '0006_merge_seating_and_student_start'),
        ('contests', '0007_examseatplan_excluded_user_ids'),
        ('contests', '0008_attendance_proctor_only'),
        ('contests', '0009_exam_audience'),
        ('contests', '0010_preserve_exam_on_creator_deletion'),
        ('contests', '0011_exam_domain_plan'),
        ('contests', '0011_exam_experience_feedback'),
        ('contests', '0012_merge_feedback_and_domains'),
        ('contests', '0013_attendance_patrol'),
        ('contests', '0014_patrol_record'),
        ('contests', '0015_instruction_language'),
        ('contests', '0016_automatic_coding_results'),
    ]

    dependencies = [
        ('classrooms', '0002_current_baseline'),
        ('contests', '0002_current_baseline'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='contest',
            name='individual_duration_minutes',
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='contest',
            name='seating_enabled',
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name='ExamSeatPlan',
            fields=[
                ('contest', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to='contests.contest')),
                ('grid', models.JSONField()),
                ('version', models.PositiveIntegerField()),
            ],
        ),
        migrations.AddField(
            model_name='contestparticipant',
            name='started_as_student',
            field=models.BooleanField(editable=False, null=True),
        ),
        migrations.RunPython(
            code=snapshot_attempts,
            reverse_code=migrations.RunPython.noop,
        ),
        migrations.AddField(
            model_name='examseatplan',
            name='doors',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='examseatplan',
            name='excluded_user_ids',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name='contest',
            name='attendance_proctor_only',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='contest',
            name='restrict_students',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='contest',
            name='assigned_students',
            field=models.ManyToManyField(blank=True, related_name='assigned_exams', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AlterField(
            model_name='contest',
            name='owner',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='owned_contests', to=settings.AUTH_USER_MODEL, verbose_name='主辦者'),
        ),
        migrations.CreateModel(
            name='ExamDomainPlan',
            fields=[
                ('contest', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to='contests.contest')),
                ('revision', models.PositiveIntegerField(default=0)),
                ('domains', models.JSONField(default=list)),
            ],
        ),
        migrations.CreateModel(
            name='ExamExperienceFeedback',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('attempt_id', models.UUIDField(editable=False)),
                ('rating', models.PositiveSmallIntegerField()),
                ('comment', models.CharField(blank=True, max_length=1000)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('participant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to='contests.contestparticipant')),
            ],
            options={
                'constraints': [models.UniqueConstraint(fields=('participant', 'attempt_id'), name='exam_feedback_per_attempt'), models.CheckConstraint(condition=models.Q(('rating__range', (1, 5))), name='exam_feedback_valid_rating')],
            },
        ),
        migrations.AddField(
            model_name='contest',
            name='attendance_patrol',
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name='PatrolRecord',
            fields=[
                ('event', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to='contests.examevent')),
                ('note', models.CharField(blank=True, max_length=200)),
                ('photo', models.BinaryField(blank=True, default=bytes)),
            ],
        ),
        migrations.AddField(
            model_name='contest',
            name='source_language',
            field=models.CharField(blank=True, default='', max_length=16),
        ),
        migrations.AddField(
            model_name='contest',
            name='legacy_manual_results',
            field=models.BooleanField(db_default=False, default=False, editable=False),
        ),
        migrations.AddField(
            model_name='contestparticipant',
            name='pending_report_hash',
            field=models.CharField(editable=False, max_length=64, null=True),
        ),
        migrations.RunPython(
            code=preserve_closed_exams,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
