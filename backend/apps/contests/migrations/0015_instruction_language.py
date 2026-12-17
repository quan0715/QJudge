from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0014_patrol_record")]
    operations = [
        migrations.AddField(
            model_name="contest", name="source_language",
            field=models.CharField(max_length=16, blank=True, default=""),
        ),
    ]
