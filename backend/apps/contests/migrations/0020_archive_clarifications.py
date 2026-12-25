"""Keep all rows and the explicit table name. Retire the public model and reverse lookups."""
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def retire_permissions(apps, schema_editor):
    # A fresh install never creates these. Leave custom role assignments intact.
    db = schema_editor.connection.alias
    permission = apps.get_model("auth", "Permission")
    user = apps.get_model(settings.AUTH_USER_MODEL)
    group = apps.get_model("auth", "Group")
    grants = user.user_permissions.through.objects.using(db).values("permission_id")
    roles = group.permissions.through.objects.using(db).values("permission_id")
    permission.objects.using(db).filter(
        content_type__app_label="contests",
        content_type__model__in=["clarification", "archivedclarification"],
        codename__in=[f"{action}_clarification" for action in ("add", "change", "delete", "view")],
    ).exclude(pk__in=grants).exclude(pk__in=roles).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("contests", "0019_gradeappealmessage_grade_change_submittedanswer"),
        ("auth", "0012_alter_user_first_name_max_length"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.RenameModel("Clarification", "ArchivedClarification"),
        migrations.AlterModelOptions(
            name="archivedclarification",
            options={"default_permissions": (), "ordering": ["created_at"]},
        ),
        migrations.AlterField(
            model_name="archivedclarification",
            name="author",
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to=settings.AUTH_USER_MODEL, verbose_name='提問者'),
        ),
        migrations.AlterField(
            model_name="archivedclarification",
            name="problem",
            field=models.ForeignKey(blank=True, help_text='若為 null 則為一般問題', null=True, on_delete=django.db.models.deletion.CASCADE, related_name='+', to='problems.codingproblem', verbose_name='題目'),
        ),
        migrations.AlterField(
            model_name="archivedclarification",
            name="contest",
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='+', to='contests.contest', verbose_name='考試'),
        ),
        migrations.RunPython(retire_permissions, migrations.RunPython.noop),
    ]
