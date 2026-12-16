from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0013_attendance_patrol")]
    operations = [
        migrations.CreateModel(
            name="PatrolRecord",
            fields=[
                ("event", models.OneToOneField(on_delete=models.CASCADE, primary_key=True,
                                              serialize=False, to="contests.examevent")),
                ("note", models.CharField(blank=True, max_length=200)),
                ("photo", models.BinaryField(blank=True, default=bytes)),
            ],
        ),
    ]
