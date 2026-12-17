"""Dispatch one question/language per task. A stale task cannot replace a newer edit."""
import logging
import uuid
from functools import partial

import httpx
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction

from apps.contests.models import Contest
from apps.contests.permissions import can_manage_contest
from apps.contests.services.question_translations import (
    ACTIVE, digest, editable, effective_status, hashes, language_of, pending_fields, source_fields,
)
from apps.oauth.resource_tokens import issue_resource_token
from apps.question_bank.models import ContestQuestionTranslation

logger = logging.getLogger(__name__)


def enqueue(row, current, user):
    if effective_status(row) in ACTIVE or not pending_fields(row, current):
        return
    job_id = uuid.uuid4()
    row.job_id = job_id
    row.status = "queued"
    row.save(update_fields=["status", "job_id", "updated_at"])
    transaction.on_commit(partial(dispatch, row.pk, str(job_id), digest(current), user.pk))


def dispatch(row_id, job_id, expected, user_id):
    from apps.contests.tasks import translate_question
    try:
        translate_question.delay(row_id, job_id, expected, user_id)
    except Exception:
        mark_failed(row_id, job_id)
        logger.exception("Could not dispatch translation %s", job_id)


def mark_failed(row_id, job_id):
    ContestQuestionTranslation.objects.filter(pk=row_id, job_id=job_id).update(status="failed", job_id=None)


def request_translation(user, source_language, target_language, fields, context):
    token = issue_resource_token(user, audience="ai-service", scopes=frozenset({"ai:translate"}))
    response = httpx.post(
        f"{settings.AI_SERVICE_URL.rstrip('/')}/v1/translations",
        headers={"Authorization": f"Bearer {token}"},
        json={"source_language": source_language, "target_language": target_language, "fields": fields, "context": context},
        timeout=httpx.Timeout(90.0, connect=5.0),
    )
    response.raise_for_status()
    data = response.json()
    result = data["fields"]
    if not isinstance(result, dict) or set(result) != set(fields) or not all(isinstance(t, str) and t.strip() for t in result.values()):
        raise ValueError("Incomplete translation fields")
    usage = data.get("usage") or {}
    logger.info("Question translation %s to %s, tokens in=%s out=%s", source_language, target_language, usage.get("input_tokens"), usage.get("output_tokens"))
    return result


def locked_row(row_id, job_id, contest_id, status):
    # All translation mutations acquire the contest lock first, like source edits.
    contest = Contest.objects.select_for_update().filter(pk=contest_id).first()
    if not contest:
        return None
    row = (
        ContestQuestionTranslation.objects.select_related(
            "contest", "binding__contest", "binding__exam_question__group", "binding__coding_problem__question_asset",
        ).select_for_update(of=("self",)).filter(pk=row_id, job_id=job_id, status=status).first()
    )
    if row and not editable(contest):
        mark_failed(row_id, job_id)
        return None
    return row


def current_source(row):
    target = row.contest or row.binding
    fields = source_fields(target)
    source_language = language_of(target, fields)
    return fields, source_language, hashes(fields, source_language)


def run_translation(row_id, job_id, expected, user_id):
    owner = ContestQuestionTranslation.objects.filter(pk=row_id).values_list("contest_id", "binding__contest_id").first()
    contest_id = owner and (owner[0] or owner[1])
    if not contest_id:
        return
    with transaction.atomic():
        row = locked_row(row_id, job_id, contest_id, "queued")
        if row is None:
            return
        user = get_user_model().objects.filter(pk=user_id, is_active=True).first()
        fields, lang, current = current_source(row)
        if user is None or not can_manage_contest(user, row.contest or row.binding.contest) or digest(current) != expected:
            mark_failed(row_id, job_id)
            return
        keys = pending_fields(row, current)
        if not keys or lang == row.language:
            row.job_id = None
            row.status = "idle"
            row.save()
            return
        row.status = "running"
        row.save(update_fields=["status", "updated_at"])

    try:
        requested = {key: fields[key] for key in keys}
        context = {key: text for key, text in fields.items() if key not in requested}
        result = request_translation(user, lang, row.language, requested, context)
        with transaction.atomic():
            row = locked_row(row_id, job_id, contest_id, "running")
            if row is None:
                return
            _, _, latest = current_source(row)
            if digest(latest) != expected:
                mark_failed(row_id, job_id)
                return
            # Only retain fields that still exist in this source.
            row.fields = {k: v for k, v in row.fields.items() if k in latest}
            row.source_hashes = {k: v for k, v in row.source_hashes.items() if k in latest}
            row.manual_fields = [k for k in row.manual_fields if k in latest]
            row.suggestions = {k: v for k, v in row.suggestions.items() if k in latest and v["hash"] == latest[k]}
            for key, text in result.items():
                if key in row.manual_fields:
                    row.suggestions[key] = {"text": text, "hash": current[key]}
                else:
                    row.fields[key] = text
                    row.source_hashes[key] = current[key]
            row.job_id = None
            row.status = "idle"
            row.save()
    except Exception:
        mark_failed(row_id, job_id)
        logger.exception("Question translation failed for job %s", job_id)
