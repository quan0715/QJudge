from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0010_preserve_exam_on_creator_deletion")]

    operations = [
        migrations.CreateModel(
            name="ExamDomainPlan",
            fields=[
                ("contest", models.OneToOneField(
                    on_delete=models.CASCADE, primary_key=True, serialize=False, to="contests.contest",
                )),
                ("revision", models.PositiveIntegerField(default=0)),
                ("domains", models.JSONField(default=list)),
            ],
        ),
    ]
