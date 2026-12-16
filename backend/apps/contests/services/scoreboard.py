from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Literal, Optional

from django.core.exceptions import PermissionDenied
from django.utils.crypto import salted_hmac

from apps.contests.models import Contest, ExamStatus
from apps.contests.permissions import MANAGER_SCOPE_ROLES, get_contest_scope_role
from apps.contests.services.participation import attempted_participants
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.question_bank.problem_labels import label_for_contest_problem_order
from apps.submissions.models import Submission
from apps.users.models import User
from apps.users.serializers import EmbeddedUserSerializer

# Draw without replacement until the pool is exhausted. The viewer also reserves a
# name, so classmates see the same aliases regardless of who opens the board.
_STANDINGS_NAMES = (
    "周杰倫", "水豚", "五月天", "海獺", "蔡依林", "柴犬", "林俊傑", "企鵝", "孫燕姿", "小熊貓",
    "陳奕迅", "狐獴", "張惠妹", "樹懶", "陶喆", "河豚", "梁靜茹", "鴨嘴獸", "王力宏", "浣熊",
    "蘇打綠", "虎鯨", "田馥甄", "柯基", "告五人", "無尾熊", "盧廣仲", "雪豹", "韋禮安", "白鯨",
    "鄧紫棋", "貓頭鷹", "徐佳瑩", "羊駝", "茄子蛋", "北極熊", "蕭敬騰", "章魚", "蔡健雅", "穿山甲",
    "王心凌", "長頸鹿", "張韶涵", "狐狸", "楊丞琳", "刺蝟", "潘瑋柏", "海豹", "林宥嘉", "袋鼠",
    "郭靜", "石虎", "戴佩妮", "角鴞", "張震嶽", "橘貓", "動力火車", "飛鼠", "伍佰", "變色龍",
    "李宗盛", "螢火蟲", "羅大佑", "雲豹", "張學友", "玄鳳鸚鵡", "劉德華", "海龜", "王菲", "鯨鯊",
    "張國榮", "白頭翁", "梅艷芳", "大嘴鳥", "鄭秀文", "樹蛙", "周華健", "天竺鼠", "張雨生", "拉布拉多",
    "鄧麗君", "梅花鹿", "蕭亞軒", "食蟻獸", "陳綺貞", "蝠魟", "宇宙人", "哈士奇", "理想混蛋", "大熊貓",
    "滅火器", "麝香豬", "八三夭", "金絲猴", "美秀集團", "黑面琵鷺", "周興哲", "台灣黑熊", "魏如萱", "海豚",
    "阿滴", "志祺七七", "千千", "木曜四超玩", "蔡阿嘎", "白癡公主", "阿翰",
    "黃氏兄弟", "HowHow", "這群人", "滴妹", "Joeman", "蔡哥", "視網膜",
    "阿啾", "博恩", "啾啾鞋", "洋蔥", "魚乾", "六指淵", "張百寬",
)


def _standings_aliases(contest_id: int, rows: list[dict]) -> dict[int, str]:
    aliases = {}
    pool = []
    # Assign in start order, independent of scores and ranking.
    for index, row in enumerate(sorted(rows, key=lambda r: (r["started_at"] or r["joined_at"], r["user"]["id"]))):
        if not pool:
            pool = list(_STANDINGS_NAMES)
        user_id = row["user"]["id"]
        digest = salted_hmac("contests.standings.name", f"{contest_id}:{user_id}", algorithm="sha256").digest()
        name = pool.pop(int.from_bytes(digest, "big") % len(pool))
        cycle = index // len(_STANDINGS_NAMES) + 1
        aliases[user_id] = name if cycle == 1 else f"{name} {cycle}"
    return aliases


ScoreboardMode = Literal["scoreboard", "student", "projection", "export"]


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
        projection = user_scope.mode == "projection"
        manager = (
            user_scope.mode in ("scoreboard", "projection")
            and viewer is not None
            and viewer.is_authenticated
            and get_contest_scope_role(viewer, contest) in MANAGER_SCOPE_ROLES
        )
        if projection and (
            not manager or contest.contest_type != "coding" or contest.individual_duration_minutes
            or not contest.scoreboard_visible_during_contest
        ):
            raise PermissionDenied("Standings projection is not available.")
        privileged = export or (manager and not projection)
        result = ScoreboardService._build_rows(contest, show_titles=privileged, status_default="-" if export else None)
        standings_list = result.standings
        if contest.individual_duration_minutes:
            standings_list.sort(key=lambda item: item["user"]["username"])
        else:
            standings_list.sort(key=lambda x: (-x["total_score"], -x["solved"], x["time"]))
            for index, item in enumerate(standings_list):
                item["rank"] = index + 1

        if privileged:
            return result

        viewer_id = viewer.pk if not projection and viewer and viewer.is_authenticated else None
        aliases = _standings_aliases(contest.pk, standings_list)
        return ScoreboardResult(
            problems=result.problems,
            standings=[
                ScoreboardService._student_row(contest.pk, viewer_id, row, aliases[row["user"]["id"]])
                for row in standings_list
            ],
        )

    @staticmethod
    def _student_row(contest_id: int, viewer_id: int | None, row: dict, alias: str) -> dict:
        # Only expose ranking data. Never forward the embedded user or attendance metadata.
        public = {k: row[k] for k in ("rank", "solved", "total_score", "time", "problems") if k in row}
        user_id = row["user"]["id"]
        # Every view uses the same random portrait, never the profile photo.
        token = salted_hmac("contests.standings", f"{contest_id}:{user_id}", algorithm="sha256").hexdigest()
        public["avatar_seed"] = int(token[24:32], 16)
        if viewer_id == user_id:
            return {**public, "user": {"id": user_id}, "display_name": row["display_name"]}

        return {**public, "user": {"id": f"anon:{token[:24]}"}, "anonymous_name": alias}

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
