from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Literal, Optional

from apps.contests.models import Contest, ExamStatus
from apps.contests.permissions import MANAGER_SCOPE_ROLES, get_contest_scope_role
from apps.contests.services.participation import attempted_participants
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.question_bank.problem_labels import label_for_contest_problem_order
from apps.submissions.models import Submission
from apps.users.models import User
from apps.users.serializers import EmbeddedUserSerializer

ScoreboardMode = Literal["scoreboard", "export"]


@dataclass(frozen=True)
class ScoreboardScope:
    viewer: Optional[User]
    mode: ScoreboardMode = "scoreboard"


@dataclass(frozen=True)
class ScoreboardResult:
    problems: List[Dict[str, Any]]
    standings: List[Dict[str, Any]]


class ScoreboardService:
    """
    Shared standings calculation for API and export flows.
    """

    @staticmethod
    def calculate(contest: Contest, user_scope: ScoreboardScope) -> ScoreboardResult:
        export = user_scope.mode == "export"
        viewer = user_scope.viewer
        show_titles = export or (
            viewer is not None and viewer.is_authenticated and get_contest_scope_role(viewer, contest) in MANAGER_SCOPE_ROLES
        )
        result = ScoreboardService._build_rows(contest, show_titles=show_titles, status_default="-" if export else None)
        standings_list = result.standings
        if contest.individual_duration_minutes:
            standings_list.sort(key=lambda item: item["user"]["username"])
        else:
            standings_list.sort(key=lambda x: (-x["total_score"], -x["solved"], x["time"]))
            for index, item in enumerate(standings_list):
                item["rank"] = index + 1

        return result

    @staticmethod
    def participant_score(contest: Contest, user_id: int) -> tuple[float, float | None]:
        """Use the standings rules for one student's score without ranking the class."""
        result = ScoreboardService._build_rows(contest, show_titles=False, status_default=None, participant_user_id=user_id)
        maximum = sum(problem["score"] for problem in result.problems)
        score = result.standings[0]["total_score"] if result.standings else None
        return float(maximum), float(score) if score is not None else None

    @staticmethod
    def _build_rows(
        contest: Contest, *, show_titles: bool, status_default: str | None, participant_user_id: int | None = None,
    ) -> ScoreboardResult:
        fields = ["coding_problem_id", "question_asset_id", "order", "score"]
        if show_titles:
            fields.append("question_asset__title")
        bindings = ContestQuestionBinding.objects.filter(
            contest=contest, binding_type=QuestionAsset.AssetType.CODING,
        ).order_by("order").values_list(*fields, named=True)
        problems_data = []
        max_score_by_problem = {}
        for binding in bindings:
            problem_id = str(binding.coding_problem_id or binding.question_asset_id)
            score = binding.score or 0
            if binding.coding_problem_id:
                max_score_by_problem[problem_id] = score
            problems_data.append({
                "id": problem_id,
                "title": binding.question_asset__title if show_titles else None,
                "order": binding.order,
                "label": label_for_contest_problem_order(binding.order),
                "score": score,
            })

        # user__profile feeds both the embedded user payload and the display name.
        participants = attempted_participants(contest).select_related("user__profile")

        # The loop below only reads these columns; keep it free of per-row queries
        # because the classroom gradebook runs one scoreboard per bound contest.
        submissions = (
            Submission.objects.filter(contest=contest)
            .values_list("user_id", "problem_id", "status", "score", "created_at", named=True)
            .order_by("created_at")
        )

        if participant_user_id is not None:
            participants = participants.filter(user_id=participant_user_id)
            submissions = submissions.filter(user_id=participant_user_id)

        stats: Dict[int, Dict[str, Any]] = {}
        for participant in participants:
            profile = getattr(participant.user, "profile", None)
            stats[participant.user.id] = {
                "user": EmbeddedUserSerializer(participant.user).data,
                "display_name": getattr(profile, "display_name", "") or participant.user.username,
                "solved": 0,
                "joined_at": participant.joined_at,
                "has_finished_exam": participant.exam_status == ExamStatus.SUBMITTED,
                "started_at": participant.started_at,
                "total_score": 0,
                "time": 0,
                "problems": {},
            }

            for problem in problems_data:
                problem_key = problem["id"]
                stats[participant.user.id]["problems"][problem_key] = {
                    "status": status_default,
                    "tries": 0,
                    "submission_count": 0,
                    "time": 0,
                    "pending": False,
                    "score": 0,
                    "max_score": max_score_by_problem.get(problem_key, 0),
                }

        for submission in submissions:
            user_id = submission.user_id
            problem_id = str(submission.problem_id)

            if user_id not in stats:
                continue
            if problem_id not in stats[user_id]["problems"]:
                continue

            problem_stats = stats[user_id]["problems"][problem_id]

            problem_stats["submission_count"] += 1
            if problem_stats["status"] == "AC":
                continue

            if submission.status == "SE":
                if not problem_stats["tries"]:
                    problem_stats["status"] = "SE"
                continue

            if submission.status in ["pending", "judging"]:
                problem_stats["pending"] = True
                continue

            problem_stats["tries"] += 1
            max_problem_score = max_score_by_problem.get(problem_id, 0)

            if submission.status == "AC":
                problem_stats["pending"] = False
                problem_stats["status"] = "AC"
                start_time = contest.start_time or contest.created_at
                if contest.individual_duration_minutes:
                    start_time = stats[user_id]["started_at"] or start_time
                time_diff = submission.created_at - start_time
                minutes = int(time_diff.total_seconds() / 60)
                problem_stats["time"] = minutes

                stats[user_id]["solved"] += 1
                penalty = minutes + 20 * (problem_stats["tries"] - 1)
                stats[user_id]["time"] += penalty

                new_score = max_problem_score
                score_diff = new_score - problem_stats["score"]
                problem_stats["score"] = new_score
                stats[user_id]["total_score"] += score_diff
            else:
                problem_stats["status"] = submission.status
                submission_score = submission.score or 0
                if submission_score > problem_stats["score"]:
                    score_diff = submission_score - problem_stats["score"]
                    problem_stats["score"] = submission_score
                    stats[user_id]["total_score"] += score_diff

        return ScoreboardResult(problems=problems_data, standings=list(stats.values()))
