from types import SimpleNamespace
from unittest.mock import patch

import pytest
from django.core.exceptions import PermissionDenied

from apps.contests.services.scoreboard import (
    ScoreboardResult, ScoreboardScope, ScoreboardService, _standings_aliases, _STANDINGS_NAMES,
)


def calculate(*, exam=1, role="student", mode="scoreboard", points=100, viewer_id=1, visible=True, duration=None, kind="coding"):
    rows = [
        {
            "user": {"id": pk, "username": f"account{pk}", "email": "hidden@example.com", "profile": {}},
            "display_name": f"Name{pk}", "joined_at": "private", "started_at": "private",
            "time": 10, "problems": {"1": {"status": "WA"}}, "solved": 0, "total_score": score,
        }
        for pk, score in [(1, 50), (2, points)]
    ]
    viewer = SimpleNamespace(pk=viewer_id, is_authenticated=True)
    contest = SimpleNamespace(pk=exam, individual_duration_minutes=duration, contest_type=kind,
                              scoreboard_visible_during_contest=visible)
    with patch.object(ScoreboardService, "_build_rows", return_value=ScoreboardResult([], rows)), patch(
        "apps.contests.services.scoreboard.get_contest_scope_role", return_value=role
    ):
        return ScoreboardService.calculate(contest, ScoreboardScope(viewer, mode)).standings


def test_only_own_identity_is_visible_to_student():
    peer, me = calculate()
    assert me["user"] == {"id": 1}
    assert me["display_name"] == "Name1"
    assert set(peer) == {"user", "avatar_seed", "anonymous_name", "solved", "time", "rank", "total_score", "problems"}
    assert set(peer["user"]) == {"id"}
    assert peer["user"]["id"].startswith("anon:")
    assert peer["rank"] == 1 and me["rank"] == 2
    assert peer["problems"]["1"]["status"] == "WA"


def test_alias_follows_student_only_within_exam():
    peer = calculate()[0]
    moved = calculate(points=10)[1]
    other_exam = calculate(exam=2)[0]
    for key in ("anonymous_name", "user"):
        assert peer[key] == moved[key]
        assert peer[key] != calculate(viewer_id=3)[1][key]
        assert peer[key] == calculate(viewer_id=3)[0][key]
    assert peer["user"] != other_exam["user"]


def test_unique_names_before_reuse_and_no_collisions_on_large_boards():
    rows = [{"user": {"id": i}, "started_at": i + 1} for i in range(265)]
    first = _standings_aliases(1, rows[:len(_STANDINGS_NAMES)])
    assert len(set(first.values())) == len(_STANDINGS_NAMES)
    assert all(not name.startswith("匿名") and not name[-1].isdigit() for name in first.values())
    assert {"周杰倫", "五月天", "水豚", "海獺", "阿滴", "志祺七七", "張百寬"} <= set(first.values())
    large = _standings_aliases(1, rows[::-1])
    assert len(set(large.values())) == len(rows)
    assert all(large[user_id] == name for user_id, name in first.items())
    assert _standings_aliases(2, rows) != large


def test_manager_student_view_is_anonymous_but_management_and_export_are_identified():
    assert calculate(role="owner", mode="student") == calculate()
    for mode in ("scoreboard", "export"):
        peer = calculate(role="owner", mode=mode)[0]
        assert peer["user"]["username"] == "account2"
        assert peer["display_name"] == "Name2"


def test_projection_even_anonymizes_teacher_and_shares_portraits_with_student_view():
    projected = calculate(role="owner", mode="projection")
    assert projected == calculate(viewer_id=3)
    assert projected == calculate(role="co_owner", mode="projection", viewer_id=2)
    assert all(row["user"]["id"].startswith("anon:") and "display_name" not in row for row in projected)
    assert [r["avatar_seed"] for r in projected] == [r["avatar_seed"] for r in calculate()]


@pytest.mark.parametrize("options", [
    {"role": "student"}, {"visible": False}, {"duration": 45}, {"kind": "paper_exam"},
])
def test_projection_requires_manager_and_shared_synchronous_coding_board(options):
    with pytest.raises(PermissionDenied):
        calculate(mode="projection", **{"role": "owner", **options})
