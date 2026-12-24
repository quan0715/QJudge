from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("contests", "0017_coding_retake")]
    operations = [
        migrations.CreateModel(
            name="PracticeRetakePolicy",
            fields=[
                ("contest", models.OneToOneField(
                    on_delete=models.CASCADE, primary_key=True, serialize=False, to="contests.contest",
                )),
            ],
        ),
    ]
