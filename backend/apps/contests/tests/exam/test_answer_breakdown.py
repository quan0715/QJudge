from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from apps.contests.services import exam_answer_dashboard as dashboard


@pytest.fixture
def breakdown(monkeypatch):
    participants = MagicMock()
    participants.select_related.return_value = [
        SimpleNamespace(id=i, user=SimpleNamespace(username=f"student{i}")) for i in (1, 2, 3)
    ]
    monkeypatch.setattr(dashboard, "attempted_participants", lambda contest: participants)
    query = MagicMock()
    query.values.return_value = [
        dict(id=11, participant_id=1, answer={"selected": [0, 1, 1]}, score=Decimal("2.505"), graded_at=1),
        dict(id=12, participant_id=2, answer={"selected": 0}, score=None, graded_at=None),
    ]
    monkeypatch.setattr(dashboard.ExamAnswer.objects, "filter", lambda **kwargs: query)
    return SimpleNamespace(id="q", question_type="multiple_choice", options=["A", "B"], correct_answer=[1])


def test_choices_count_students_once_and_keep_nonrespondents_separate(breakdown):
    result = dashboard.build_question_detail(object(), breakdown)
    assert result["score_bands"] == [{"label": "2.51", "count": 1}]
    assert result["omitted_count"] == 1
    assert result["omitted_participants"] == [{"participant_id": 3, "username": "student3", "display_name": ""}]
    first, second = result["option_distribution"]
    assert (first["count"], first["percent"], first["is_correct"]) == (2, 100, False)
    assert (second["count"], second["percent"], second["is_correct"]) == (1, 50, True)
    assert [p["participant_id"] for p in second["participants"]] == [1]


def test_essay_progress_only_counts_returned_answers(breakdown):
    breakdown.question_type = "essay"
    result = dashboard.build_question_detail(object(), breakdown)
    assert result["grading_progress"] == {"graded": 1, "total": 2}
    assert "option_distribution" not in result
    assert "omitted_participants" not in result
    assert result["responses"][1]["score"] is None
