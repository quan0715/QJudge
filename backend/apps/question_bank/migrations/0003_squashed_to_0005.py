import apps.question_bank.models
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    replaces = [
        ('question_bank', '0003_preserve_exam_assets'),
        ('question_bank', '0004_contest_question_translation'),
        ('question_bank', '0005_instruction_translation'),
    ]

    dependencies = [
        ('contests', '0015_instruction_language'),
        ('question_bank', '0002_current_baseline'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name='questionasset',
            name='owner',
            field=models.ForeignKey(null=True, on_delete=apps.question_bank.models.preserve_exam_assets, related_name='question_assets', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='contestquestionbinding',
            name='source_language',
            field=models.CharField(blank=True, default='', max_length=16),
        ),
        migrations.CreateModel(
            name='ContestQuestionTranslation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('language', models.CharField(max_length=16)),
                ('fields', models.JSONField(default=dict)),
                ('source_hashes', models.JSONField(default=dict)),
                ('manual_fields', models.JSONField(default=list)),
                ('suggestions', models.JSONField(default=dict)),
                ('status', models.CharField(default='idle', max_length=12)),
                ('job_id', models.UUIDField(null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('binding', models.ForeignKey(null=True, on_delete=django.db.models.deletion.CASCADE, related_name='translations', to='question_bank.contestquestionbinding')),
                ('contest', models.ForeignKey(null=True, on_delete=django.db.models.deletion.CASCADE, related_name='translations', to='contests.contest')),
            ],
            options={
                'constraints': [models.UniqueConstraint(fields=('binding', 'language'), name='contest_question_translation_locale'), models.UniqueConstraint(fields=('contest', 'language'), name='contest_instruction_locale'), models.CheckConstraint(condition=models.Q(models.Q(('binding__isnull', True), ('contest__isnull', False)), models.Q(('binding__isnull', False), ('contest__isnull', True)), _connector='OR'), name='contest_translation_one_owner')],
            },
        ),
    ]
