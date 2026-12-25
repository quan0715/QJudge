from importlib import import_module

import pytest
from django.apps import apps
from django.db import connection

from apps.classrooms.models import Classroom
from apps.classrooms.serializers import ClassroomCreateUpdateSerializer
from apps.core.entity_appearance_v1 import PRESET_COVERS
from apps.question_bank.models import QuestionBank
from apps.question_bank.serializers import QuestionBankSerializer
from apps.users.models import User


@pytest.mark.parametrize("serializer", [ClassroomCreateUpdateSerializer, QuestionBankSerializer])
def test_cached_form_cannot_restore_retired_choices(serializer):
    form = serializer(data={"icon": "catalog", "cover_url": next(iter(PRESET_COVERS))}, partial=True)
    assert form.is_valid(), form.errors
    assert form.validated_data == {"icon": "book", "cover_url": ""}


@pytest.mark.django_db
def test_normalization_is_selective_and_idempotent():
    migration = import_module("apps.core.migrations.0002_normalize_entity_appearance")
    teacher = User.objects.create_user(username="appearance", email="appearance@example.com")
    preset = next(iter(PRESET_COVERS))
    objects = []
    for model in (Classroom, QuestionBank):
        for i, (icon, cover, expected_icon, expected_cover) in enumerate([
            ("chemistry", preset, "science", ""),
            ("reportdata", preset + "&custom=1", "chart", preset + "&custom=1"),
            ("portfolio", "", "book", ""),
            ("education", "", "book", ""),
            ("code", preset, "code", ""),
            ("custom", "https://example.org/cover", "custom", "https://example.org/cover"),
        ]):
            extra = {"invite_code": f"APP{i:05d}"} if model is Classroom else {}
            row = model.objects.create(name=f"Example {i}", owner=teacher, icon=icon, cover_url=cover, **extra)
            objects.append((row, expected_icon, expected_cover, row.updated_at))

    for _ in range(2):
        migration.normalize(apps, connection.schema_editor())
        for row, icon, cover, timestamp in objects:
            row.refresh_from_db()
            assert (row.icon, row.cover_url, row.updated_at) == (icon, cover, timestamp)
