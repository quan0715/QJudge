"""
Active exam session and conflict-resolution helpers.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from django.core.cache import cache
from django.utils import timezone

from apps.contests.models import Contest, ContestParticipant, ExamStatus
from apps.contests.permissions import can_manage_contest
from apps.contests.services.activity_log import log_contest_activity

ACTIVE_SESSION_KEY_PREFIX = "exam:active"
DEFAULT_ACTIVE_TTL_SECONDS = 2 * 60 * 60


@dataclass
class SessionConflict:
    contest: Contest
    participant: ContestParticipant
    key: str
    active_session: dict[str, Any] | None


def get_device_id(request) -> str:
    return (
        request.headers.get("X-Device-Id")
        or request.data.get("device_id")
        or request.query_params.get("device_id")
        or "unknown-device"
    )


def get_client_ip(request) -> str:
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")


def get_token_jti(request) -> str:
    token = getattr(request, "auth", None)
    if token is None:
        return ""
    try:
        return str(token.get("jti", ""))
    except Exception:
        try:
            return str(token.payload.get("jti", ""))
        except Exception:
            return ""


def get_login_jti(request) -> str:
    """Use the signed session identity, stable across access token refreshes."""
    token = getattr(request, "auth", None)
    if hasattr(token, "get") and token.get("session_jti"):
        return str(token.get("session_jti"))
    return get_token_jti(request)


def get_refresh_jti(request) -> str:
    """Read the authenticated session identity, or its refresh cookie."""
    from django.conf import settings

    token = getattr(request, "auth", None)
    if token is not None and token.get("session_jti"):
        return str(token["session_jti"])

    cookie_name = getattr(settings, "JWT_AUTH_REFRESH_COOKIE", "refresh_token")
    raw = request.COOKIES.get(cookie_name)
    if not raw:
        return ""
    try:
        from rest_framework_simplejwt.tokens import RefreshToken

        token = RefreshToken(raw)
        return str(token.get("jti", ""))
    except Exception:
        return ""


def active_session_key(contest_id: int, user_id: int) -> str:
    return f"{ACTIVE_SESSION_KEY_PREFIX}:{contest_id}:{user_id}"


def build_active_session_ttl(contest: Contest) -> int:
    if contest.end_time:
        remaining = int((contest.end_time - timezone.now()).total_seconds())
        return max(remaining + 30 * 60, 30 * 60)
    return DEFAULT_ACTIVE_TTL_SECONDS


def get_active_session(contest_id: int, user_id: int) -> dict[str, Any] | None:
    value = cache.get(active_session_key(contest_id, user_id))
    return value if isinstance(value, dict) else None


def get_active_sessions(contest_id: int, user_ids: list[int]) -> dict[int, dict[str, Any] | None]:
    if not user_ids:
        return {}
    key_by_user_id = {user_id: active_session_key(contest_id, user_id) for user_id in user_ids}
    values = cache.get_many(key_by_user_id.values())
    return {
        user_id: values.get(key) if isinstance(values.get(key), dict) else None
        for user_id, key in key_by_user_id.items()
    }


def set_active_session(contest: Contest, participant: ContestParticipant, request, device_id: str) -> None:
    user_agent = request.META.get("HTTP_USER_AGENT", "")[:512]
    payload = {
        "contest_id": contest.id,
        "participant_id": participant.id,
        "user_id": participant.user_id,
        "device_id": device_id,
        "ip": get_client_ip(request),
        "ua": user_agent,
        "jti": get_token_jti(request),
        "session_jti": get_login_jti(request),
        "updated_at": timezone.now().isoformat(),
    }
    cache.set(
        active_session_key(contest.id, participant.user_id),
        payload,
        timeout=build_active_session_ttl(contest),
    )


def clear_active_session(contest_id: int, user_id: int) -> None:
    cache.delete(active_session_key(contest_id, user_id))


def find_exam_conflict(user, device_id: str) -> SessionConflict | None:
    now = timezone.now()
    active_participant = (
        ContestParticipant.objects.select_related("contest")
        .filter(
            user=user,
            contest__status="published",
            contest__cheat_detection_enabled=True,
            contest__start_time__lte=now,
            contest__end_time__gte=now,
            exam_status__in=[
                ExamStatus.IN_PROGRESS,
                ExamStatus.PAUSED,
                ExamStatus.LOCKED,
            ],
        )
        .order_by("-started_at", "-id")
        .first()
    )
    if not active_participant:
        return None

    contest = active_participant.contest
    key = active_session_key(contest.id, user.id)
    active = get_active_session(contest.id, user.id)

    # No active-session key still counts as conflict during active exam window.
    if active is None:
        return SessionConflict(
            contest=contest,
            participant=active_participant,
            key=key,
            active_session=None,
        )

    if active.get("device_id") == device_id:
        return None

    return SessionConflict(
        contest=contest,
        participant=active_participant,
        key=key,
        active_session=active,
    )


# ---------------------------------------------------------------------------
# Part A: Blacklist other device tokens on exam start
# ---------------------------------------------------------------------------

EXAM_ALLOWED_JTI_PREFIX = "auth:exam_jti"
EXAM_ALLOWED_JTI_INDEX_PREFIX = "auth:exam_jti:index"
# Default TTL matches ACCESS_TOKEN_LIFETIME (8 h) + small buffer
_EXAM_JTI_LOCK_TTL_SECONDS = 8 * 60 * 60 + 600


def _exam_allowed_jti_key(user_id: int, contest_id) -> str:
    return f"{EXAM_ALLOWED_JTI_PREFIX}:{user_id}:{contest_id}"


def _exam_allowed_jti_index_key(user_id: int) -> str:
    return f"{EXAM_ALLOWED_JTI_INDEX_PREFIX}:{user_id}"


def _load_exam_jti_index(user_id: int) -> list[str]:
    value = cache.get(_exam_allowed_jti_index_key(user_id))
    if not isinstance(value, list):
        return []
    return [str(item) for item in value]


def _save_exam_jti_index(user_id: int, contest_ids: list[str]) -> None:
    cache.set(_exam_allowed_jti_index_key(user_id), contest_ids, timeout=_EXAM_JTI_LOCK_TTL_SECONDS)


def set_exam_allowed_jti(user_id: int, contest_id, jti: str) -> None:
    """Pin this user's allowed session JTI in Redis.

    While this key exists, ``is_access_token_allowed`` will reject any
    access token whose session JTI does not match.
    """
    cache.set(_exam_allowed_jti_key(user_id, contest_id), jti, timeout=_EXAM_JTI_LOCK_TTL_SECONDS)
    contest_ids = _load_exam_jti_index(user_id)
    cid_str = str(contest_id)
    if cid_str not in contest_ids:
        contest_ids.append(cid_str)
    _save_exam_jti_index(user_id, contest_ids)


def clear_exam_allowed_jti(user_id: int, contest_id=None) -> None:
    """Remove JTI pin(s).

    - With contest_id: clear one contest-scoped pin.
    - Without contest_id: clear all indexed pins for this user.
    """
    index_key = _exam_allowed_jti_index_key(user_id)
    contest_ids = _load_exam_jti_index(user_id)
    if contest_id is not None:
        cid_str = str(contest_id)
        cache.delete(_exam_allowed_jti_key(user_id, contest_id))
        if cid_str in contest_ids:
            contest_ids.remove(cid_str)
        if contest_ids:
            _save_exam_jti_index(user_id, contest_ids)
        else:
            cache.delete(index_key)
        return

    for cid in contest_ids:
        cache.delete(_exam_allowed_jti_key(user_id, cid))
    cache.delete(index_key)


def is_access_token_allowed(user_id: int, jti: str) -> bool:
    """Check whether the access token's session JTI is allowed.

    * If no pin exists → all tokens are allowed (normal operation).
    * If a pin exists → only the pinned JTI is allowed.
    """
    # Failsafe: if the user is no longer in an active exam lock state, release
    # any stale pin(s) to avoid login redirect loops.
    now = timezone.now()
    active_contest_ids = list(
        ContestParticipant.objects.filter(
            user_id=user_id,
            contest__status="published",
            contest__cheat_detection_enabled=True,
            contest__start_time__lte=now,
            contest__end_time__gte=now,
            exam_status__in=[
                ExamStatus.IN_PROGRESS,
                ExamStatus.PAUSED,
                ExamStatus.LOCKED,
            ],
        ).values_list("contest_id", flat=True)
    )
    if not active_contest_ids:
        clear_exam_allowed_jti(user_id)
        return True

    for contest_id in active_contest_ids:
        allowed = cache.get(_exam_allowed_jti_key(user_id, contest_id))
        if allowed is None:
            continue
        if allowed != jti:
            return False
    return True


def has_student_exam_in_progress(user) -> bool:
    """Whether *user* is a student in the middle of any timed exam right now.

    MCP and other third-party tokens carry no device identity, so they cannot
    take part in the session pin above. They are refused for as long as this
    holds. Contests the user manages do not count, so an unfinished staff test
    run never cuts a teacher off from grading.
    """
    now = timezone.now()
    attempts = ContestParticipant.objects.filter(
        user=user,
        contest__status="published",
        contest__start_time__lte=now,
        contest__end_time__gte=now,
        exam_status__in=[
            ExamStatus.IN_PROGRESS,
            ExamStatus.PAUSED,
            ExamStatus.LOCKED,
        ],
    ).select_related("contest")
    return any(not can_manage_contest(user, attempt.contest) for attempt in attempts)


def renew_exam_login(user_id: int, device_id: str, session_jti: str) -> None:
    """Allow an authenticated re-login on the device already taking the exam."""
    for contest_id in _load_exam_jti_index(user_id):
        active = get_active_session(contest_id, user_id)
        if active and active.get("device_id") == device_id:
            set_exam_allowed_jti(user_id, contest_id, session_jti)


def blacklist_other_tokens(user, access_jti: str, refresh_jti: str = "", contest_id=None) -> int:
    """Blacklist all outstanding JWT tokens for *user* except the current
    session's refresh token **and** pin the allowed session JTI in Redis
    so that other devices' access tokens are immediately rejected at the
    authentication layer.

    *refresh_jti* is used to exclude the current session's refresh token from
    blacklisting and as the exam identity. Access-only tokens use *access_jti*.

    Returns the number of refresh tokens that were newly blacklisted.
    """
    from rest_framework_simplejwt.token_blacklist.models import (
        BlacklistedToken,
        OutstandingToken,
    )

    # 1) Blacklist refresh tokens (prevents token refresh)
    qs = OutstandingToken.objects.filter(user=user)
    if refresh_jti:
        qs = qs.exclude(jti=refresh_jti)
    tokens = qs
    count = 0
    for token in tokens:
        _, created = BlacklistedToken.objects.get_or_create(token=token)
        if created:
            count += 1

    # 2) Pin allowed JTI (immediately rejects other access tokens)
    if contest_id is not None:
        set_exam_allowed_jti(user.id, contest_id, refresh_jti or access_jti)

    return count


# ---------------------------------------------------------------------------
# Part B: Standalone device-conflict check (usable outside ViewSet mixins)
# ---------------------------------------------------------------------------

def build_device_conflict_payload(contest, participant, request) -> dict[str, Any] | None:
    """Return conflict payload if the request comes from a different device.

    Returns ``None`` when there is no conflict. Views own HTTP response
    serialization and status codes.

    This check applies to ALL exam contests (not just cheat_detection_enabled)
    because device-session integrity is fundamental to exam fairness.
    """
    device_id = get_device_id(request)
    active = get_active_session(contest.id, participant.user_id)
    if active and active.get("device_id") and active.get("device_id") != device_id:
        log_contest_activity(
            contest,
            participant.user,
            "concurrent_login_detected",
            (
                "Blocked concurrent exam login: "
                f"existing_device_id={active.get('device_id')}; "
                f"incoming_device_id={device_id}"
            ),
        )
        return {
            "code": "EXAM_ACTIVE_OTHER_DEVICE",
            "message": "Another device is currently active for this exam session.",
            "active_exam": {
                "contest_id": contest.id,
                "contest_name": contest.name,
                "exam_status": participant.exam_status,
                "started_at": participant.started_at,
            },
        }
    return None
