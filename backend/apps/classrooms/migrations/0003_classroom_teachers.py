from django.conf import settings
from django.db import migrations, models


def enrol_creators(apps, schema_editor):
    rooms = apps.get_model("classrooms", "Classroom").objects.using(schema_editor.connection.alias)
    members = apps.get_model("classrooms", "ClassroomMember").objects.using(schema_editor.connection.alias)
    for room_id, creator_id in rooms.values_list("pk", "owner_id").iterator():
        members.update_or_create(
            classroom_id=room_id, user_id=creator_id, defaults={"role": "teacher"}
        )


class Migration(migrations.Migration):
    dependencies = [("classrooms", "0002_current_baseline")]
    operations = [
        migrations.AlterField(
            model_name="classroom", name="owner",
            field=models.ForeignKey(null=True, on_delete=models.SET_NULL,
                                    related_name="owned_classrooms", to=settings.AUTH_USER_MODEL,
                                    verbose_name="建立者"),
        ),
        migrations.AlterField(
            model_name="classroommember", name="role",
            field=models.CharField(choices=[("student", "Student"), ("ta", "TA"), ("teacher", "Teacher")],
                                   default="student", max_length=10, verbose_name="角色"),
        ),
        migrations.RunPython(enrol_creators),
    ]
