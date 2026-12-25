"""Canonicalize only retired selections, without touching custom art or timestamps."""
from django.db import migrations, models

from apps.core.entity_appearance_v1 import ICON_REPLACEMENTS, PRESET_COVERS


def normalize(apps, schema_editor):
    for app, name in [("classrooms", "Classroom"), ("question_bank", "QuestionBank")]:
        rows = apps.get_model(app, name)._base_manager.using(schema_editor.connection.alias)
        rows.filter(icon__in=ICON_REPLACEMENTS).update(
            icon=models.Case(
                *(models.When(icon=old, then=models.Value(new))
                  for old, new in ICON_REPLACEMENTS.items()),
                default=models.F("icon"),
                output_field=models.CharField(),
            )
        )
        rows.filter(cover_url__in=PRESET_COVERS).update(cover_url="")


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0001_current_baseline"),
        ("classrooms", "0003_classroom_teachers"),
        ("question_bank", "0005_instruction_translation"),
    ]
    # The old client already renders these canonical values. Never guess a previous
    # icon or restore a hidden stock photo on downgrade (the map is many-to-one).
    operations = [migrations.RunPython(normalize, migrations.RunPython.noop)]
