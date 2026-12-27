from __future__ import annotations

from typing import Any

from apps.contests.models import ExamQuestion, ExamQuestionType
from apps.problems.models import CodingProblem

from .models import (
    ContestQuestionBinding,
    QuestionAsset,
    QuestionBankMembership,
)

QUESTION_TYPE_CODING = "coding"
QUESTION_TYPE_EXAM = "exam"


def extract_content_from_payload(payload: dict) -> dict[str, str]:
    """Read the canonical statement shared by the editor, translation hashes and exports."""
    keys = ("description", "input_description", "output_description", "hint")
    source = payload if isinstance(payload, dict) else {}
    # Old imports stored whole statements by locale. Never fill a deliberately
    # cleared modern field from that snapshot or mix fields across languages.
    if not any(key in source for key in keys):
        rows = source.get("translations")
        if isinstance(rows, list):
            candidates = [
                row for row in rows
                if isinstance(row, dict) and isinstance(row.get("description"), str)
                and row["description"].strip()
            ]
            if candidates:
                source = next((row for row in candidates if row.get("language") == "zh-TW"), candidates[0])
    return {key: source[key] if isinstance(source.get(key), str) else "" for key in keys}


def _asset_type_for_exam_question_type(question_type: str) -> str:
    mapping = {
        ExamQuestionType.TRUE_FALSE: QuestionAsset.AssetType.TRUE_FALSE,
        ExamQuestionType.SINGLE_CHOICE: QuestionAsset.AssetType.SINGLE_CHOICE,
        ExamQuestionType.MULTIPLE_CHOICE: QuestionAsset.AssetType.MULTIPLE_CHOICE,
        ExamQuestionType.SHORT_ANSWER: QuestionAsset.AssetType.SHORT_ANSWER,
        ExamQuestionType.ESSAY: QuestionAsset.AssetType.ESSAY,
    }
    return mapping.get(question_type, QuestionAsset.AssetType.ESSAY)


def _asset_type_for_bank_question_payload(*, question_type: str, metadata, options, correct_answer) -> str:
    if question_type == QUESTION_TYPE_CODING:
        return QuestionAsset.AssetType.CODING

    if isinstance(correct_answer, bool):
        return QuestionAsset.AssetType.TRUE_FALSE
    if isinstance(correct_answer, list):
        return QuestionAsset.AssetType.MULTIPLE_CHOICE
    if isinstance(correct_answer, int) and isinstance(options, list) and options:
        return QuestionAsset.AssetType.SINGLE_CHOICE
    raw_type = (metadata if isinstance(metadata, dict) else {}).get("question_type")
    return _asset_type_for_exam_question_type(raw_type or ExamQuestionType.ESSAY)


def _build_bank_question_asset_payload_from_components(
    *,
    question_type: str,
    score: int,
    order: int,
    difficulty: str,
    time_limit: int,
    memory_limit: int,
    options,
    correct_answer,
    metadata,
    coding_ext: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload = {
        "score": score,
        "order": order,
        "difficulty": difficulty,
        "time_limit": time_limit,
        "memory_limit": memory_limit,
        "options": options or [],
        "correct_answer": correct_answer,
        "metadata": metadata or {},
    }
    if question_type == QUESTION_TYPE_CODING:
        coding_payload = coding_ext or {}
        content = extract_content_from_payload(coding_payload)
        payload["description"] = content["description"]
        payload["input_description"] = content["input_description"]
        payload["output_description"] = content["output_description"]
        payload["hint"] = content["hint"]
        payload.update(
            {
                "test_cases": coding_payload.get("test_cases") or [],
                "language_configs": coding_payload.get("language_configs") or [],
                "forbidden_keywords": coding_payload.get("forbidden_keywords") or [],
                "required_keywords": coding_payload.get("required_keywords") or [],
            }
        )
    else:
        payload["question_type"] = _asset_type_for_exam_question_type(
            (metadata if isinstance(metadata, dict) else {}).get("question_type", "")
        )
    return payload


def update_question_asset_content(
    *,
    question_asset: QuestionAsset,
    title: str,
    prompt: str,
    payload: dict[str, Any],
) -> None:
    QuestionAsset.objects.filter(pk=question_asset.pk).update(
        title=title or "",
        prompt=prompt or "",
        payload=payload or {},
    )
    question_asset.title = title or ""
    question_asset.prompt = prompt or ""
    question_asset.payload = payload or {}


def create_question_asset(
    *,
    owner,
    asset_type: str,
    title: str,
    prompt: str,
    payload: dict[str, Any],
) -> QuestionAsset:
    return QuestionAsset.objects.create(
        owner=owner,
        asset_type=asset_type,
        title=title or "",
        prompt=prompt or "",
        payload=payload or {},
    )


def create_question_asset_for_bank_payload(
    *,
    owner,
    title: str,
    prompt: str,
    question_type: str,
    score: int,
    order: int,
    difficulty: str,
    time_limit: int,
    memory_limit: int,
    options,
    correct_answer,
    metadata,
    coding_ext: dict[str, Any] | None = None,
) -> QuestionAsset:
    payload = _build_bank_question_asset_payload_from_components(
        question_type=question_type,
        score=score,
        order=order,
        difficulty=difficulty,
        time_limit=time_limit,
        memory_limit=memory_limit,
        options=options,
        correct_answer=correct_answer,
        metadata=metadata,
        coding_ext=coding_ext,
    )
    asset_type = _asset_type_for_bank_question_payload(
        question_type=question_type,
        metadata=metadata,
        options=options,
        correct_answer=correct_answer,
    )
    return create_question_asset(
        owner=owner,
        asset_type=asset_type,
        title=title or "",
        prompt=prompt or "",
        payload=payload,
    )


def write_coding_content_to_asset(
    *,
    owner,
    title: str,
    prompt: str,
    difficulty: str,
    content_fields: dict[str, str] | None = None,
    time_limit: int = 1000,
    memory_limit: int = 128,
    test_cases: list[dict[str, Any]] | None = None,
    language_configs: list[dict[str, Any]] | None = None,
    forbidden_keywords: list[str] | None = None,
    required_keywords: list[str] | None = None,
    source_type: str | None = None,
    source_id: str | None = None,
    existing_asset: QuestionAsset | None = None,
) -> QuestionAsset:
    """Write coding problem content to QuestionAsset (source of truth)."""
    cf = content_fields or {}
    payload = {
        "difficulty": difficulty or "medium",
        "time_limit": time_limit,
        "memory_limit": memory_limit,
        "description": cf.get("description", ""),
        "input_description": cf.get("input_description", ""),
        "output_description": cf.get("output_description", ""),
        "hint": cf.get("hint", ""),
        "test_cases": test_cases or [],
        "language_configs": language_configs or [],
        "forbidden_keywords": forbidden_keywords or [],
        "required_keywords": required_keywords or [],
    }
    if source_id:
        payload["source_type"] = source_type or "problem"
        payload["source_id"] = source_id

    if existing_asset:
        QuestionAsset.objects.filter(pk=existing_asset.pk).update(
            owner=owner or existing_asset.owner,
            asset_type=QuestionAsset.AssetType.CODING,
        )
        existing_asset.refresh_from_db(fields=["owner", "asset_type"])
        update_question_asset_content(
            question_asset=existing_asset,
            title=title or "",
            prompt=prompt or "",
            payload=payload,
        )
        return existing_asset

    return create_question_asset(
        owner=owner,
        asset_type=QuestionAsset.AssetType.CODING,
        title=title or "",
        prompt=prompt or "",
        payload=payload,
    )


def ensure_problem_question_asset(*, problem: CodingProblem, actor=None) -> QuestionAsset:
    """Ensure a CodingProblem has a QuestionAsset."""
    if problem.question_asset_id:
        return problem.question_asset

    owner = actor or problem.created_by
    if owner is None:
        raise ValueError(f"Cannot resolve owner for problem {problem.id}")

    question_asset = write_coding_content_to_asset(
        owner=owner,
        title="",
        prompt="",
        difficulty="medium",
        content_fields={},
        time_limit=problem.time_limit,
        memory_limit=problem.memory_limit,
        test_cases=list(
            problem.test_cases.values(
                "input_data", "output_data", "is_sample",
                "weight_percent", "order", "is_hidden",
            )
        ),
        language_configs=list(
            problem.language_configs.values(
                "language", "template_code", "is_enabled", "order",
            )
        ),
        forbidden_keywords=problem.forbidden_keywords or [],
        required_keywords=problem.required_keywords or [],
        source_type="problem",
        source_id=str(problem.id),
    )

    CodingProblem.objects.filter(pk=problem.pk).update(question_asset=question_asset)
    problem.question_asset = question_asset
    return question_asset


def sync_exam_question_question_asset(
    *,
    exam_question: ExamQuestion,
) -> QuestionAsset:
    title = (exam_question.prompt or "").replace("\n", " ").strip()[:120] or f"{(exam_question.order or 0) + 1}."
    prompt = exam_question.prompt or ""
    payload = {
        "question_type": exam_question.question_type,
        "options": exam_question.options or [],
        "correct_answer": exam_question.correct_answer,
        "answer_format": exam_question.answer_format,
        "reference_answer_document": exam_question.reference_answer_document,
        "explanation": exam_question.explanation,
        "explanation_document": exam_question.explanation_document,
        "score": exam_question.score,
        "order": exam_question.order,
        "source_type": "exam_question",
        "source_id": str(exam_question.id),
        "source_contest_id": str(exam_question.contest_id),
    }
    asset_type = _asset_type_for_exam_question_type(exam_question.question_type)

    if exam_question.question_asset_id:
        question_asset = exam_question.question_asset
        QuestionAsset.objects.filter(pk=question_asset.pk).update(
            owner=exam_question.contest.owner,
            asset_type=asset_type,
        )
        question_asset.refresh_from_db(fields=["owner", "asset_type"])
        update_question_asset_content(
            question_asset=question_asset,
            title=title,
            prompt=prompt,
            payload=payload,
        )
    else:
        question_asset = create_question_asset(
            owner=exam_question.contest.owner,
            asset_type=asset_type,
            title=title,
            prompt=prompt,
            payload=payload,
        )
    ExamQuestion.objects.filter(pk=exam_question.pk).update(question_asset=question_asset)
    exam_question.question_asset = question_asset
    return question_asset


def ensure_question_bank_membership(
    *,
    bank,
    question_asset: QuestionAsset,
    order: int,
    actor=None,
) -> QuestionBankMembership:
    membership, _ = QuestionBankMembership.objects.update_or_create(
        bank=bank,
        question_asset=question_asset,
        defaults={
            "order": order,
            "added_by": actor,
        },
    )
    return membership


def cleanup_orphan_asset_if_needed(question_asset, *, coding_problem=None):
    """Delete QuestionAsset (+ CodingProblem) if no contest bindings or bank memberships remain."""
    if question_asset is None:
        return False

    has_bindings = ContestQuestionBinding.objects.filter(
        question_asset=question_asset,
    ).exists()
    if has_bindings:
        return False

    has_bank = QuestionBankMembership.objects.filter(
        question_asset=question_asset,
    ).exists()
    if has_bank:
        return False

    if coding_problem is not None:
        coding_problem.delete()

    question_asset.delete()
    return True


def ensure_contest_binding_for_exam_question(
    *,
    exam_question: ExamQuestion,
    actor=None,
) -> ContestQuestionBinding:
    question_asset = exam_question.question_asset
    if not question_asset:
        question_asset = sync_exam_question_question_asset(exam_question=exam_question)
    return ContestQuestionBinding.objects.update_or_create(
        exam_question=exam_question,
        defaults={
            "contest": exam_question.contest,
            "question_asset": question_asset,
            "binding_type": _asset_type_for_exam_question_type(exam_question.question_type),
            "order": exam_question.order,
            "score": exam_question.score,
            "created_by": actor,
        },
    )[0]
