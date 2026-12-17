"""Translated statements belong to a contest binding; scoring stays on the original."""
import hashlib
import json
import re
from datetime import timedelta

from django.utils import timezone

from apps.contests.models import Contest, ExamQuestion
from apps.question_bank.models import ContestQuestionBinding
from apps.question_bank.question_assets import extract_content_from_payload


LANGUAGES = ("zh-TW", "en", "ja", "ko")
# Keep code, math and indented blocks byte-for-byte in the change detector.
PROTECTED = re.compile(r"(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|^(?: {4}|\t)[^\n]*)", re.M)
ACTIVE = {"queued", "running"}
LEASE = timedelta(minutes=15)


def editable(contest):
    """Managers may prepare or correct translations at any time, as they may edit questions."""
    return True


def digest(value):
    raw = json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(raw).hexdigest()


def normalized(text):
    parts = PROTECTED.split(text.replace("\r\n", "\n"))
    parts[::2] = [re.sub(r"\*\*([^*\n]+)\*\*", r"\1", part) for part in parts[::2]]
    return "".join(parts)


def paper_fields(question):
    fields = {"prompt": question.prompt}
    if question.group_id:
        fields.update(group_title=question.group.title, group_stem=question.group.shared_stem_markdown)
    fields.update({f"option_{i}": option for i, option in enumerate(question.options or [])})
    return {key: text for key, text in fields.items() if isinstance(text, str) and text.strip()}


def coding_fields(binding):
    problem = binding.coding_problem
    asset = problem.question_asset if problem else None
    if not asset:
        return {}
    fields = {"title": asset.title, **extract_content_from_payload(asset.payload)}
    return {key: text for key, text in fields.items() if isinstance(text, str) and text.strip()}


def source_fields(binding):
    if isinstance(binding, Contest):
        return {key: text for key in ("description", "rules") if (text := getattr(binding, key)) and text.strip()}
    if binding.exam_question_id:
        return paper_fields(binding.exam_question)
    return coding_fields(binding)


def language_of(binding, fields):
    if binding and binding.source_language:
        return binding.source_language
    sample = "\n".join(fields.values())
    for lang, characters in (
        ("ja", r"[ぁ-ゖァ-ヺ]"), ("ko", r"[가-힣]"),
        ("zh-TW", r"[\u3400-\u9fff]"),
    ):
        if re.search(characters, sample):
            return lang
    return "en"


def hashes(fields, language):
    return {key: digest([language, normalized(value)]) for key, value in fields.items()}


def effective_status(row):
    if row.status in ACTIVE and timezone.now() - row.updated_at >= LEASE:
        return "failed"
    return row.status


def version(row, current):
    fields = {k: v for k, v in row.fields.items() if k in current}
    stale = [k for k, h in current.items() if not fields.get(k) or row.source_hashes.get(k) != h]
    suggestions = {
        k: s["text"] for k, s in row.suggestions.items()
        if k in stale and s["hash"] == current[k]
    }
    return {
        "language": row.language, "fields": fields, "stale_fields": stale,
        "suggestions": suggestions, "status": effective_status(row),
        "revision": digest([row.updated_at.isoformat(), current]),
    }


def translation_data(binding, fields, *, staff=False):
    lang = language_of(binding, fields)
    current = hashes(fields, lang)
    versions = [
        version(row, current) for row in binding.translations.all() if row.language != lang
    ] if binding else []
    if staff:
        return {"source_language": lang, "fields": fields, "versions": versions}
    return {
        "source_language": lang,
        "translations": {
            v["language"]: v["fields"] for v in versions
            if current and not v["stale_fields"]
        },
    }


def instruction_data(contest):
    fields = source_fields(contest)
    return translation_data(contest, fields) if fields else {}


def items(contest, scope="questions"):
    if scope == "instructions":
        fields = source_fields(contest)
        if fields:
            yield str(contest.pk), contest, fields, None
        return
    if contest.contest_type == "paper_exam":
        questions = (
            ExamQuestion.objects.filter(contest=contest)
            .select_related("question_binding", "group")
            .prefetch_related("question_binding__translations")
            .order_by("order", "id")
        )
        for q in questions:
            yield str(q.pk), getattr(q, "question_binding", None), paper_fields(q), q
    else:
        bindings = (
            ContestQuestionBinding.objects.filter(contest=contest, binding_type="coding")
            .select_related("coding_problem__question_asset")
            .prefetch_related("translations").order_by("order", "id")
        )
        for b in bindings:
            yield str(b.pk), b, coding_fields(b), None


def dashboard(contest, scope="questions"):
    return {
        "can_edit": editable(contest),
        "questions": [
            {"id": key, **translation_data(binding, fields, staff=True)}
            for key, binding, fields, _ in items(contest, scope)
        ],
    }


def pending_fields(row, current):
    info = version(row, current)
    return [k for k in info["stale_fields"] if k not in info["suggestions"]]
