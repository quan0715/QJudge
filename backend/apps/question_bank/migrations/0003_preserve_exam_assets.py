from django.conf import settings
from django.db import migrations, models

from apps.question_bank.models import preserve_exam_assets


class Migration(migrations.Migration):
    dependencies = [
        ("question_bank", "0002_current_baseline"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.AlterField(
            model_name="questionasset", name="owner",
            field=models.ForeignKey(
                to=settings.AUTH_USER_MODEL, on_delete=preserve_exam_assets,
                null=True, related_name="question_assets",
            ),
        ),
    ]
