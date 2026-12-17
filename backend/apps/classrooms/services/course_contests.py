"""Classroom workflows that orchestrate contest bindings."""

from __future__ import annotations

from dataclasses import dataclass

from django.db import transaction

from apps.classrooms.models import Classroom, ClassroomContest
from apps.contests.models import Contest
from apps.contests.services.audience import validate_audience


@dataclass(frozen=True)
class BoundClassroomContestResult:
    binding: ClassroomContest
    created: bool


def _create_bound_contest(
    classroom: Classroom,
    *,
    actor,
    data: dict,
    cheat_detection_enabled: bool,
) -> BoundClassroomContestResult:
    with transaction.atomic():
        contest = Contest.objects.create(
            owner=actor,
            restrict_students=data.get("assigned_student_ids") is not None,
            name=data["name"],
            description=data.get("description", ""),
            contest_type=data["contest_type"],
            start_time=data.get("start_time"),
            end_time=data.get("end_time"),
            individual_duration_minutes=data.get("individual_duration_minutes"),
            attendance_check_enabled=data.get("attendance_check_enabled", False),
            cheat_detection_enabled=cheat_detection_enabled,
            allow_multiple_joins=data.get("allow_multiple_joins", False),
            results_published=data["contest_type"] == "paper_exam" and data.get("results_published", False),
        )
        binding = ClassroomContest.objects.create(classroom=classroom, contest=contest)
        if contest.restrict_students:
            validate_audience(contest, data)
            contest.assigned_students.set(data["assigned_student_ids"])
    return BoundClassroomContestResult(
        binding=binding,
        created=True,
    )


def create_classroom_contest(
    classroom: Classroom,
    *,
    actor,
    data: dict,
) -> BoundClassroomContestResult:
    return _create_bound_contest(
        classroom,
        actor=actor,
        data=data,
        cheat_detection_enabled=data.get("cheat_detection_enabled", False),
    )
