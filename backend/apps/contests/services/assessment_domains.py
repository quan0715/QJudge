"""Grade projections only. No domain contributes points to the official score."""
from collections import defaultdict
from statistics import mean

from apps.question_bank.models import QuestionAsset
from apps.submissions.models import Submission

from ..models import ExamAnswer, ExamDomainPlan, ExamStatus
from ..permissions import get_contest_scope_role
from .exam_scoring import ExamScoringService
from .participation import attempted_participants
from .scoreboard import ScoreboardScope, ScoreboardService


def question_keys(contest):
    """Editor keys are local to this exam. Coding standings use the adapter ID instead."""
    if contest.contest_type == "paper_exam":
        return {str(q): str(q) for q in contest.exam_questions.values_list("pk", flat=True)}
    rows = contest.question_bindings.filter(binding_type=QuestionAsset.AssetType.CODING)
    return {str(pk): str(problem or asset) for pk, problem, asset in rows.values_list(
        "pk", "coding_problem_id", "question_asset_id"
    )}


def can_view_domain_report(contest, user):
    if contest.status != "published" or not (contest.results_published or contest.individual_duration_minutes):
        return False
    if get_contest_scope_role(user, contest) in {"outsider", "anonymous"}:
        return False
    attempt = attempted_participants(contest).filter(user=user)
    if not contest.individual_duration_minutes:
        return attempt.exists()
    return attempt.filter(exam_status=ExamStatus.SUBMITTED).exists() and not Submission.objects.filter(
        contest=contest, user=user, status__in=Submission.UNFINISHED_STATUSES,
    ).exists()


def current_domains(plan, keys, *, editor=False):
    # Deleting a question must not leave a phantom axis member or attach it to a replacement.
    return [{"name": d["name"], "questions": [q if editor else keys[q] for q in d["questions"] if q in keys]}
            for d in plan.domains]


def _has_content(value):
    """Autosave may leave an empty answer row. Choice index 0 is a real answer."""
    if isinstance(value, dict):
        return any(_has_content(item) for item in value.values())
    if isinstance(value, list):
        return bool(value)
    if isinstance(value, str):
        return bool(value.strip())
    return value is not None and value is not False


def _paper_scores(contest):
    scoring = ExamScoringService(contest)
    maximum = scoring.get_effective_max_scores()
    weights = {str(q.id): float(scoring.round_score(maximum[q.id]))
               for q in scoring.get_questions() if q.is_normal and maximum[q.id] > 0}
    answers = defaultdict(dict)
    for answer in ExamAnswer.objects.filter(participant__contest=contest).only(
        "participant_id", "question_id", "score", "answer"
    ):
        if answer.score is None and not _has_content(answer.answer):
            continue
        answers[answer.participant_id][answer.question_id] = answer
    rows = {}
    for participant in attempted_participants(contest).only("user_id"):
        submitted = answers[participant.pk]
        breakdown = scoring.get_participant_breakdown(participant, submitted)
        rows[str(participant.user_id)] = {
            str(item["question_id"]): item["score"] if item["question_id"] in submitted else 0
            for item in breakdown.items
        }
    return weights, rows


def _coding_scores(contest):
    # Domain reports join official scores to the roster by user ID, never by a public alias.
    board = ScoreboardService.calculate(contest, ScoreboardScope(viewer=None, mode="export"))
    weights = {p["id"]: p["score"] for p in board.problems if p["score"] > 0}
    rows = {
        str(row["user"]["id"]): {
            key: None if cell["pending"] or cell["status"] == "SE" else cell["score"]
            for key, cell in row["problems"].items()
        } for row in board.standings
    }
    return weights, rows


def _rate(keys, weights, row):
    # A blank is zero. Work still being graded is absent from both sums.
    graded = [key for key in keys if row.get(key) is not None]
    maximum = sum(weights[key] for key in graded)
    return sum(row[key] for key in graded) / maximum if maximum else None


def domain_report(contest, student_id=None, *, staff_copy=False):
    plan = ExamDomainPlan.objects.filter(contest=contest).first()
    if not plan or not plan.domains:
        return []
    domains = current_domains(plan, question_keys(contest))
    weights, rows = (_paper_scores if contest.contest_type == "paper_exam" else _coding_scores)(contest)
    result = []
    for domain in domains:
        keys = [key for key in domain["questions"] if key in weights]
        rates = {uid: _rate(keys, weights, row) for uid, row in rows.items()}
        graded = [value for value in rates.values() if value is not None]
        average = mean(graded) if graded else None
        if student_id is None:
            result.append({"name": domain["name"], "questions": keys, "rates": rates,
                           "average": average, "maximum": sum(weights[k] for k in keys)})
        elif keys:
            result.append({"name": domain["name"], "count": len(keys),
                           "rate": rates.get(str(student_id)),
                           "average": average if staff_copy or contest.results_published else None})
    return result
