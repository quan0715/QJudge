from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0009_exam_audience"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.AlterField(
            model_name="contest", name="owner",
            field=models.ForeignKey(
                to=settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, blank=True,
                null=True, related_name="owned_contests", verbose_name="主辦者",
            ),
        ),
    ]
