"""Exercise the API, report and chart against the same ordered judge history."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from apps.contests.exporters.data_service import ContestDataService
from apps.contests.exporters.dto import ParticipantDTO, SubmissionDTO
from apps.contests.exporters.renderers.student_timeline import timeline_context
from apps.contests.services import scoreboard
from apps.submissions.models import Submission


@pytest.mark.parametrize("minutes, expected", [(None, 26), (30, 24)])
def test_first_accept_freezes_source_and_score_without_losing_retries(monkeypatch, minutes, expected):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    contest = SimpleNamespace(start_time=start, individual_duration_minutes=minutes)
    user = SimpleNamespace(id=1, username="student")
    participant = SimpleNamespace(user=user, started_at=start + timedelta(minutes=2),
                                  joined_at=start, exam_status="submitted")
    problem = SimpleNamespace(coding_problem_id="a", order=1, score=50)
    attempts = [
        ("SE", 99), ("pending", 99), ("judging", 99), ("WA", 80), ("SE", 99),
        ("AC", 0), ("pending", 0), ("AC", 100),
    ]
    rows = [
        SubmissionDTO(i, user.id, "a", status, score, created_at=start + timedelta(minutes=i))
        for i, (status, score) in enumerate(attempts, 1)
    ]
    bindings = Mock()
    bindings.filter.return_value.order_by.return_value.values_list.return_value = [problem]
    monkeypatch.setattr(scoreboard.ContestQuestionBinding, "objects", bindings)
    submissions = Mock()
    submissions.filter.return_value.values_list.return_value.order_by.return_value = rows
    monkeypatch.setattr(Submission, "objects", submissions)
    roster = Mock()
    roster.return_value.select_related.return_value = [participant]
    monkeypatch.setattr(scoreboard, "attempted_participants", roster)
    monkeypatch.setattr(scoreboard, "EmbeddedUserSerializer", lambda student: SimpleNamespace(data={"id": student.id}))

    board = scoreboard.ScoreboardService._build_rows(contest, show_titles=False, status_default=None)
    live, = board.standings
    cell = live["problems"]["a"]
    assert (cell["submission_count"], cell["tries"], cell["pending"]) == (8, 2, False)
    assert live["time"] == expected

    service = ContestDataService(contest)
    problems = [SimpleNamespace(problem_id="a", max_score=50, label="A")]
    service.get_contest_problems = lambda: problems
    report = service._score_rows(user.id, [ParticipantDTO(user.id, user.username)], rows, ranked=not minutes)
    recorded = report.user_stats
    assert recorded.problems["a"].counted_submission_id == 6
    assert recorded.problems["a"].tries == 2
    assert recorded.penalty == 26  # Reports use the contest clock.
    chart = timeline_context(problems, rows, start, start + timedelta(hours=1))
    assert live["total_score"] == recorded.total_score == chart["final_score"] == 50
    assert live["solved"] == recorded.solved == chart["solved"] == 1
    assert [a["kind"] for a in chart["attempts"]].count("partial") == 1
    assert len(chart["attempts"]) == len(rows)
