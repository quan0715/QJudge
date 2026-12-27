"""Paper and coding score breakdowns."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from django.utils import timezone

from apps.contests.exporters.data_service import ContestDataService, best_submission
from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamAnswer,
    ExamQuestion,
    ExamQuestionType,
)
from apps.contests.services.paper_question_labels import build_paper_question_labels


ACTIVE_SUBMISSION_STATUSES = {"AC", "WA", "TLE", "MLE", "RE", "CE", "SE", "KR", "NS"}


def _question_status(
    question: ExamQuestion, answer: ExamAnswer | None
) -> dict[str, Any]:
    if answer is None:
        return {"code": "missing", "label": "未作答", "color": "gray"}
    if answer.score is None:
        return {"code": "pending", "label": "待批改", "color": "warm-gray"}
    if float(answer.score) >= float(question.score):
        return {"code": "correct", "label": "正確", "color": "green"}
    if float(answer.score) > 0:
        return {"code": "partial", "label": "部分得分", "color": "cyan"}
    return {"code": "incorrect", "label": "未得分", "color": "red"}


def _normalize_answer_value(question_type: str, value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        return {"raw": value}

    if question_type in (
        ExamQuestionType.TRUE_FALSE,
        ExamQuestionType.SINGLE_CHOICE,
    ):
        return {"selected": value.get("selected")}

    if question_type == ExamQuestionType.MULTIPLE_CHOICE:
        selected = value.get("selected", [])
        return {"selected": selected if isinstance(selected, list) else [selected]}

    if question_type in (ExamQuestionType.SHORT_ANSWER, ExamQuestionType.ESSAY):
        return {"text": value.get("text", "")}

    return value


def _build_paper_exam_report(
    contest: Contest, participant: ContestParticipant
) -> tuple[dict[str, Any], dict[str, Any]]:
    from .exam_scoring import ExamScoringService, ExamQuestionScorePolicy

    questions = list(
        ExamQuestion.objects.filter(contest=contest).order_by("order", "id")
    )
    question_labels = build_paper_question_labels(
        questions, expand_question_numbers=contest.expand_question_numbers
    )
    answers = {
        answer.question_id: answer
        for answer in ExamAnswer.objects.filter(participant=participant).select_related("graded_by")
    }

    scoring = ExamScoringService(contest, questions=questions)
    breakdown = scoring.get_participant_breakdown(participant, answers)
    effective_max = scoring.get_effective_max_scores()
    items_by_question_id = {item["question_id"]: item for item in breakdown.items}
    overview_rows: list[dict[str, Any]] = []
    details: list[dict[str, Any]] = []

    for index, question in enumerate(questions, start=1):
        answer = answers.get(question.id)
        policy = question.score_policy
        item = items_by_question_id.get(question.id)

        # Determine displayed score based on policy
        if policy == ExamQuestionScorePolicy.EXCLUDED:
            earned_score = None
            question_score = float(scoring.round_score(question.score))
            status = {"code": "excluded", "label": "不計分", "color": "gray"}
        elif policy == ExamQuestionScorePolicy.REDISTRIBUTE:
            earned_score = None
            question_score = None
            status = {"code": "redistribute", "label": "配分重分配", "color": "blue"}
        elif policy == ExamQuestionScorePolicy.FULL_MARKS:
            question_score = float(scoring.round_score(question.score))
            earned_score = question_score
            status = {"code": "full_marks", "label": "送分", "color": "green"}
        else:
            status = _question_status(question, answer)
            question_score = float(
                scoring.round_score(effective_max.get(question.id, question.score))
            )
            earned_score = (
                float(scoring.round_score(item["score"]))
                if item and item.get("score") is not None
                else None
            )

        row = {
            "question_id": str(question.id),
            "index": index,
            "question_label": question_labels[question.id],
            "question_type": question.question_type,
            "status": status,
            "score": earned_score,
            "max_score": question_score,
            "score_policy": policy,
        }
        overview_rows.append(row)
        details.append(
            {
                **row,
                "prompt": question.prompt,
                "options": question.options or [],
                "correct_answer": question.correct_answer,
                "explanation": question.explanation,
                "answer": _normalize_answer_value(
                    question.question_type, answer.answer if answer else {}
                ),
                "feedback": answer.feedback if answer else "",
                "graded_by_username": answer.graded_by.username
                if answer and answer.graded_by
                else None,
                "graded_at": answer.graded_at.isoformat()
                if answer and answer.graded_at
                else None,
                "is_correct": answer.is_correct if answer else None,
            }
        )

    overview = {
        "total_score": breakdown.total_score,
        "max_score": breakdown.max_total_score,
        "correct_rate": round((breakdown.correct_count / breakdown.graded_count) * 100, 1)
        if breakdown.graded_count else 0.0,
        "graded_count": breakdown.graded_count,
        "total_questions": len(questions),
    }
    report = {
        "overview_rows": overview_rows,
        "question_details": details,
    }
    return overview, report


def _build_coding_report(
    contest: Contest, participant: ContestParticipant
) -> tuple[dict[str, Any], dict[str, Any]]:
    data_service = ContestDataService(contest)
    contest_problems = data_service.get_contest_problems()
    standings = data_service.calculate_standings(participant.user_id)
    submissions = data_service.get_submissions(participant.user_id, include_code=False)
    user_stats = standings.user_stats
    problem_stats = user_stats.problems if user_stats else {}
    start_time = contest.start_time or contest.created_at or timezone.now()

    problems_by_id = {}
    for problem in contest_problems:
        problems_by_id.setdefault(str(problem.problem_id), problem)

    submissions_by_problem = defaultdict(list)
    effective_submissions = 0
    status_counts: dict[str, int] = defaultdict(int)
    timeline_rows: list[dict[str, Any]] = []
    cumulative_rows: list[dict[str, Any]] = [
        {
            "created_at": start_time.isoformat(),
            "minutes_from_start": 0,
            "score": 0,
            "solved": 0,
        }
    ]

    solved_problem_ids: set[str] = set()
    cumulative_score = 0

    for sub in submissions:
        status_counts[sub.status] += 1
        minutes_from_start = max(
            int((sub.created_at - start_time).total_seconds() / 60), 0
        )
        sub_problem_id = str(sub.problem_id)
        problem = problems_by_id.get(sub_problem_id)
        submissions_by_problem[sub_problem_id].append(sub)
        if sub_problem_id not in solved_problem_ids and sub.status in ACTIVE_SUBMISSION_STATUSES:
            effective_submissions += 1
        timeline_rows.append(
            {
                "submission_id": sub.id,
                "problem_id": sub_problem_id,
                "problem_label": problem.label if problem else sub_problem_id,
                "problem_title": problem.problem.title if problem else "",
                "status": sub.status,
                "score": sub.score,
                "language": sub.language,
                "created_at": sub.created_at.isoformat(),
                "minutes_from_start": minutes_from_start,
            }
        )

        if sub.status == "AC" and sub_problem_id not in solved_problem_ids:
            solved_problem_ids.add(sub_problem_id)
            cumulative_score += problem.max_score if problem else sub.score
            cumulative_rows.append(
                {
                    "created_at": sub.created_at.isoformat(),
                    "minutes_from_start": minutes_from_start,
                    "score": cumulative_score,
                    "solved": len(solved_problem_ids),
                }
            )

    if submissions and cumulative_rows[-1]["created_at"] != timeline_rows[-1]["created_at"]:
        last_submission = timeline_rows[-1]
        cumulative_rows.append(
            {
                "created_at": last_submission["created_at"],
                "minutes_from_start": last_submission["minutes_from_start"],
                "score": cumulative_score,
                "solved": len(solved_problem_ids),
            }
        )

    grid_rows: list[dict[str, Any]] = []
    detail_rows: list[dict[str, Any]] = []
    for cp in contest_problems:
        problem_key = str(cp.problem_id)
        stat = problem_stats.get(problem_key)
        best = best_submission(submissions_by_problem.get(problem_key, []))
        row = {
            "problem_id": problem_key,
            "label": cp.label,
            "title": cp.problem.title,
            "difficulty": cp.problem.difficulty,
            "status": stat.status if stat else None,
            "score": stat.score if stat else 0,
            "max_score": stat.max_score if stat else cp.max_score,
            "tries": stat.tries if stat else 0,
            "time": stat.time if stat else None,
        }
        grid_rows.append(row)
        detail_rows.append(
            {
                **row,
                "best_submission": {
                    "id": best.id,
                    "status": best.status,
                    "score": best.score,
                    "language": best.language,
                    "created_at": best.created_at.isoformat(),
                }
                if best
                else None,
            }
        )

    accepted_count = len(solved_problem_ids)
    overview = {
        "total_score": user_stats.total_score if user_stats else 0,
        "max_score": sum(cp.max_score for cp in contest_problems),
        "solved": user_stats.solved if user_stats else 0,
        "total_problems": len(contest_problems),
        "rank": standings.rank,
        "total_participants": standings.total_participants,
        "effective_submissions": effective_submissions,
        "accepted_submissions": accepted_count,
        "accepted_rate": round(accepted_count / effective_submissions * 100, 1) if effective_submissions else 0.0,
    }
    report = {
        "problem_grid": grid_rows,
        "problem_details": detail_rows,
        "trend": {
            "submission_timeline": timeline_rows,
            "cumulative_progress": cumulative_rows,
            "status_counts": dict(status_counts),
        },
    }
    return overview, report
