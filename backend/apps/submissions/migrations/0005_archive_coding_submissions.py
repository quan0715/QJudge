from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("submissions", "0004_rehearsal_receipt")]
    operations = [
        migrations.AddField(
            model_name="submission", name="archived_attempt_id",
            field=models.UUIDField(null=True, editable=False),
        ),
    ]
