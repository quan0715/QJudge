from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0003_individual_duration")]
    operations = [
        migrations.AddField("contest", "seating_enabled", models.BooleanField(default=False)),
        migrations.CreateModel(
            name="ExamSeatPlan",
            fields=[
                ("contest", models.OneToOneField(on_delete=models.CASCADE, primary_key=True,
                                                 serialize=False, to="contests.contest")),
                ("grid", models.JSONField()),
                ("version", models.PositiveIntegerField()),
            ],
        ),
    ]
