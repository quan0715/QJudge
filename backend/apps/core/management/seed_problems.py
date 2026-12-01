"""Coding-problem bindings shared by the E2E and load-test fixtures."""
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.question_bank.question_assets import ensure_problem_question_asset


def bind_seed_problem(contest, problem, order):
    asset = problem.question_asset or ensure_problem_question_asset(
        problem=problem, actor=problem.created_by or contest.owner,
    )
    ContestQuestionBinding.objects.get_or_create(
        contest=contest,
        coding_problem=problem,
        defaults={
            "question_asset": asset,
            "binding_type": QuestionAsset.AssetType.CODING,
            "order": order,
            "score": 100,
            "source_mode": "manual",
        },
    )
