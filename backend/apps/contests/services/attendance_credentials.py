"""Issue, cache and verify QR and manual credentials."""
from __future__ import annotations

import secrets
import string
from typing import Any

from django.db import transaction
from django.core.cache import cache
from django.utils import timezone

from apps.contests.models import Contest

from .attendance_policy import (
    ATTENDANCE_TOKEN_MAX_AGE_SECONDS,
    ATTENDANCE_QR_PREFIX,
    ATTENDANCE_CACHE_PREFIX,
    ATTENDANCE_MANUAL_CODE_CACHE_PREFIX,
    ATTENDANCE_ACTIVE_CREDENTIAL_CACHE_PREFIX,
    ATTENDANCE_MANUAL_CODE_ALPHABET,
    ATTENDANCE_MANUAL_CODE_LENGTH,
    ATTENDANCE_EVENT_TYPES,
    AttendanceValidationError,
)


def _token_cache_key(token: str) -> str:
    return f"{ATTENDANCE_CACHE_PREFIX}:{token}"


def _manual_code_cache_key(code: str) -> str:
    return f"{ATTENDANCE_MANUAL_CODE_CACHE_PREFIX}:{code}"


def _active_credential_cache_key(contest: Contest) -> str:
    return f"{ATTENDANCE_ACTIVE_CREDENTIAL_CACHE_PREFIX}:v2:{contest.id}"


def normalize_attendance_manual_code(value: str) -> str:
    return "".join(char for char in value if char in string.digits)


def format_attendance_manual_code(value: str) -> str:
    return normalize_attendance_manual_code(value)


def _generate_attendance_manual_code() -> str:
    return "".join(secrets.choice(ATTENDANCE_MANUAL_CODE_ALPHABET) for _ in range(ATTENDANCE_MANUAL_CODE_LENGTH))


def _credential_cache_timeout_seconds() -> int:
    return ATTENDANCE_TOKEN_MAX_AGE_SECONDS


def _parse_cached_datetime(value: Any):
    if isinstance(value, timezone.datetime):
        return value if timezone.is_aware(value) else timezone.make_aware(value)
    if not isinstance(value, str):
        return None
    try:
        parsed = timezone.datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if timezone.is_aware(parsed) else timezone.make_aware(parsed)


def _is_active_credential_fresh(value: Any, *, now=None) -> bool:
    if not isinstance(value, dict):
        return False
    expires_at = _parse_cached_datetime(value.get("expires_at"))
    if expires_at is None:
        return False
    return (now or timezone.now()) < expires_at


def _public_attendance_credential(payload: dict[str, Any]) -> dict[str, str]:
    return {
        "token": str(payload["token"]),
        "manual_code": format_attendance_manual_code(str(payload["manual_code"])),
        "issued_at": str(payload.get("issued_at") or ""),
        "expires_at": str(payload.get("expires_at") or ""),
        "generation": str(payload.get("generation") or "1"),
    }


def _build_attendance_credential_payload(
    contest: Contest,
    *,
    token: str,
    manual_code: str,
    generation: int,
) -> dict[str, Any]:
    issued_at = timezone.now()
    expires_at = issued_at + timezone.timedelta(seconds=ATTENDANCE_TOKEN_MAX_AGE_SECONDS)
    return {
        "contest_id": str(contest.id),
        "token": token,
        "manual_code": manual_code,
        "issued_at": issued_at.isoformat(),
        "expires_at": expires_at.isoformat(),
        "generation": generation,
    }


def _generate_new_attendance_credential(
    contest: Contest,
    previous: dict[str, Any] | None,
) -> dict[str, str]:
    token = secrets.token_urlsafe(32)
    generation = int(previous.get("generation") or 0) + 1 if isinstance(previous, dict) else 1
    for _attempt in range(12):
        manual_code = _generate_attendance_manual_code()
        payload = _build_attendance_credential_payload(
            contest,
            token=token,
            manual_code=manual_code,
            generation=generation,
        )
        cache_timeout = _credential_cache_timeout_seconds()
        if cache.add(
            _manual_code_cache_key(manual_code),
            payload,
            timeout=cache_timeout,
        ):
            cache.set(
                _token_cache_key(token),
                payload,
                timeout=cache_timeout,
            )
            cache.set(
                _active_credential_cache_key(contest),
                payload,
                timeout=cache_timeout,
            )
            return _public_attendance_credential(payload)
    raise AttendanceValidationError("attendance_manual_code_generation_failed")


def create_attendance_credential(contest: Contest, purpose: str) -> dict[str, str]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    active_key = _active_credential_cache_key(contest)
    active = cache.get(active_key)
    if _is_active_credential_fresh(active):
        return _public_attendance_credential(active)

    # Serialize only rotation, including simultaneous opens on different workers.
    with transaction.atomic():
        Contest.objects.select_for_update().only("pk").get(pk=contest.pk)
        active = cache.get(active_key)
        if _is_active_credential_fresh(active):
            return _public_attendance_credential(active)
        return _generate_new_attendance_credential(contest, active)


def validate_attendance_cache_payload(contest: Contest, purpose: str, value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise AttendanceValidationError("invalid_attendance_token")
    if str(value.get("contest_id")) != str(contest.id) or purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_token")
    if not _is_active_credential_fresh(value):
        raise AttendanceValidationError("invalid_attendance_token")
    return value


def validate_attendance_token(contest: Contest, purpose: str, token: str) -> dict[str, Any]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    value = cache.get(_token_cache_key(token))
    return validate_attendance_cache_payload(contest, purpose, value)


def validate_attendance_manual_code(contest: Contest, purpose: str, manual_code: str) -> dict[str, Any]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    normalized = normalize_attendance_manual_code(manual_code)
    if len(normalized) != ATTENDANCE_MANUAL_CODE_LENGTH:
        raise AttendanceValidationError("invalid_attendance_manual_code")
    value = cache.get(_manual_code_cache_key(normalized))
    try:
        return validate_attendance_cache_payload(contest, purpose, value)
    except AttendanceValidationError:
        raise AttendanceValidationError("invalid_attendance_manual_code") from None


def build_attendance_qr_value(token: str) -> str:
    return f"{ATTENDANCE_QR_PREFIX}:{token}"


def validate_self_scan_credential(
    contest: Contest, purpose: str, token: str, manual_code: str
) -> str:
    """Validate the QR token or manual code and return the credential source label."""
    if contest.attendance_patrol or contest.attendance_proctor_only:
        raise AttendanceValidationError("attendance_not_enabled")
    if token and manual_code:
        raise AttendanceValidationError("attendance_credential_conflict")
    if not token and not manual_code:
        raise AttendanceValidationError("attendance_token_required")
    if manual_code:
        validate_attendance_manual_code(contest, purpose, manual_code)
        return "manual_code"
    validate_attendance_token(contest, purpose, token)
    return "qr_token"
