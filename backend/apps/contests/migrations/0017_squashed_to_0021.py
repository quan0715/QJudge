import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.db.models import Count, OuterRef, Subquery
from django.utils import timezone


def retire_permissions(apps, schema_editor):
    # A fresh install never creates these. Leave custom role assignments intact.
    db = schema_editor.connection.alias
    permission = apps.get_model("auth", "Permission")
    user = apps.get_model(settings.AUTH_USER_MODEL)
    group = apps.get_model("auth", "Group")
    grants = user.user_permissions.through.objects.using(db).values("permission_id")
    roles = group.permissions.through.objects.using(db).values("permission_id")
    permission.objects.using(db).filter(
        content_type__app_label="contests",
        content_type__model__in=["clarification", "archivedclarification"],
        codename__in=[f"{action}_clarification" for action in ("add", "change", "delete", "view")],
    ).exclude(pk__in=grants).exclude(pk__in=roles).delete()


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

    replaces = [
        ('contests', '0017_coding_retake'),
        ('contests', '0018_practice_retake_policy'),
        ('contests', '0019_gradeappealmessage_grade_change_submittedanswer'),
        ('contests', '0020_archive_clarifications'),
        ('contests', '0021_normalize_history'),
    ]

    dependencies = [
        ('auth', '0012_alter_user_first_name_max_length'),
        ('contests', '0016_automatic_coding_results'),
        ('question_bank', '0005_instruction_translation'),
        ('submissions', '0005_archive_coding_submissions'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='examevent',
            name='archived_attempt_id',
            field=models.UUIDField(editable=False, null=True),
        ),
        migrations.CreateModel(
            name='CodingRetake',
            fields=[
                ('attempt_id', models.UUIDField(editable=False, primary_key=True, serialize=False)),
                ('granted_at', models.DateTimeField(auto_now_add=True)),
                ('started_at', models.DateTimeField()),
                ('submitted_at', models.DateTimeField()),
                ('submit_reason', models.TextField(blank=True)),
                ('violation_count', models.IntegerField()),
                ('granted_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('participant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='retakes', to='contests.contestparticipant')),
            ],
        ),
        migrations.CreateModel(
            name='PracticeRetakePolicy',
            fields=[
                ('contest', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to='contests.contest')),
            ],
        ),
        migrations.AddField(
            model_name='gradeappealmessage',
            name='grade_change',
            field=models.JSONField(editable=False, null=True),
        ),
        migrations.CreateModel(
            name='SubmittedAnswer',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('submitted_at', models.DateTimeField()),
                ('data', models.JSONField(editable=False)),
                ('exam_answer', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='submissions', to='contests.examanswer')),
            ],
            options={
                'ordering': ['-id'],
            },
        ),
        migrations.RenameModel(
            old_name='Clarification',
            new_name='ArchivedClarification',
        ),
        migrations.AlterModelOptions(
            name='archivedclarification',
            options={'default_permissions': (), 'ordering': ['created_at']},
        ),
        migrations.AlterField(
            model_name='archivedclarification',
            name='author',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to=settings.AUTH_USER_MODEL, verbose_name='提問者'),
        ),
        migrations.AlterField(
            model_name='archivedclarification',
            name='problem',
            field=models.ForeignKey(blank=True, help_text='若為 null 則為一般問題', null=True, on_delete=django.db.models.deletion.CASCADE, related_name='+', to='problems.codingproblem', verbose_name='題目'),
        ),
        migrations.AlterField(
            model_name='archivedclarification',
            name='contest',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to='contests.contest', verbose_name='考試'),
        ),
        migrations.RunPython(
            code=retire_permissions,
            reverse_code=migrations.RunPython.noop,
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RenameField(
                    model_name='contest',
                    old_name='legacy_manual_results',
                    new_name='manual_results',
                ),
                migrations.AlterField(
                    model_name='contest',
                    name='manual_results',
                    field=models.BooleanField(db_column='legacy_manual_results', db_default=False, default=False, editable=False),
                ),
            ],
        ),
        migrations.RunPython(
            code=normalize_history,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
