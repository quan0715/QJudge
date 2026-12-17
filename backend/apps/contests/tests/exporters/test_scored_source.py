"""Validate the score transition and the sources actually printed on a coding report."""
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from django.template.loader import render_to_string
from django.utils import timezone

from apps.contests.exporters.dto import ContestProblemDTO, ParticipantDTO, ProblemDTO, SubmissionDTO
from apps.contests.exporters.renderers.student_report import StudentReportRenderer, domain_chart, grade_mark


@pytest.mark.parametrize("verdicts, expected", [
    ([("WA", 3), ("WA", 7), ("WA", 7), ("WA", 4)] * 4, 2),
    ([("WA", 7), ("AC", 10), ("WA", 8), ("AC", 10)], 2),
    ([("SE", 10), ("judging", 10), ("pending", 10), ("WA", 4)], 4),
    ([("WA", 0), ("SE", 10)], None),
    ([], None),
])
def test_only_the_submission_that_set_the_score_is_loaded(verdicts, expected):
    start = timezone.now()
    renderer = StudentReportRenderer(SimpleNamespace(start_time=start, individual_duration_minutes=None),
                                     SimpleNamespace(id=7))
    service = renderer.data_service
    service.get_participants = Mock(return_value=[ParticipantDTO(user_id=7, username="student")])
    service.get_contest_problems = Mock(return_value=[
        ContestProblemDTO("b", "p", 0, "A", ProblemDTO("p", "A", "Title"), 10),
    ])
    submissions = [
        SubmissionDTO(i, 7, "p", status, score, "python", created_at=start + timedelta(seconds=i))
        for i, (status, score) in enumerate(verdicts, 1)
    ]
    service._ordered_submissions = Mock()
    query = service._ordered_submissions.return_value
    query.filter.return_value = query
    query.values_list.return_value = submissions
    service.submission_codes = Mock(return_value={s.id: f"print({s.id})" for s in submissions})
    details = renderer._counted_details()
    if expected is None:
        service.submission_codes.assert_not_called()
        assert not details
        return
    service.submission_codes.assert_called_once_with(7, [expected])
    assert len(details) == 1
    assert details[0]["submitted"] == submissions[expected - 1].created_at
    assert details[0]["status"] == submissions[expected - 1].status
    html = render_to_string("exports/partials/student_report/problem_details.html", {"details": details})
    assert html.count("<article>") == 1 and html.count("<pre") == 1


def test_radar_uses_only_personal_graded_axes():
    rows = [{"key": str(i), "rate_fraction": i / 4, "average_fraction": 0.4} for i in range(3)]
    assert domain_chart([]) is None
    assert domain_chart(rows[:2]) is None
    assert [axis["mark"] for axis in domain_chart(rows)["axes"]] == ["#d8857a", "#d8857a", "#c7a169"]
    assert "average" not in domain_chart(rows)
    html = render_to_string("exports/partials/student_report/domains.html", {
        "domain_rows": [dict(row, average="40.0%") for row in rows],
        "domain_labels": {"domain_average": "班平均"}, "radar": domain_chart(rows),
    })
    assert "班平均" not in html and "40.0%" not in html
    rows.append({"key": "4", "rate_fraction": None, "average_fraction": 0.5})
    assert len(domain_chart(rows)["axes"]) == 3
    rows[1]["rate_fraction"] = None
    assert domain_chart(rows) is None


@pytest.mark.parametrize("rate, expected", [
    (None, None), (float("nan"), None),
    (0, "#d8857a"), (0.3999, "#d8857a"),
    (0.4, "#c7a169"), (0.5999, "#c7a169"),
    (0.6, "#aac9bb"), (0.7999, "#aac9bb"),
    (0.8, "#7cad97"), (1, "#7cad97"),
])
def test_grade_marks_match_edu_results(rate, expected):
    assert grade_mark(rate) == expected
