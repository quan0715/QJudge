import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    replaces = [
        ('submissions', '0003_submission_is_rehearsal'),
        ('submissions', '0004_rehearsal_receipt'),
        ('submissions', '0005_archive_coding_submissions'),
    ]

    dependencies = [
        ('contests', '0011_exam_experience_feedback'),
        ('submissions', '0002_current_baseline'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='submission',
            name='is_rehearsal',
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.CreateModel(
            name='RehearsalReceipt',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('request_id', models.UUIDField()),
                ('submitted_at', models.DateTimeField(auto_now_add=True)),
                ('answers', models.JSONField(default=dict)),
                ('submission_ids', models.JSONField(default=list)),
                ('contest', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to='contests.contest')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'constraints': [models.UniqueConstraint(fields=('contest', 'user', 'request_id'), name='unique_trial_hand_in')],
            },
        ),
        migrations.AddField(
            model_name='submission',
            name='archived_attempt_id',
            field=models.UUIDField(editable=False, null=True),
        ),
    ]
