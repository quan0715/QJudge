"""Short-lived, account- and problem-scoped communication with terminal workers."""
from hashlib import sha256
import logging
from uuid import uuid4

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, Throttled
from rest_framework.throttling import UserRateThrottle

from apps.contests.models import ContestParticipant, ExamStatus
from apps.contests.services.anti_cheat_session import get_active_session, get_device_id, get_login_jti
from apps.contests.services.participation import is_contest_candidate
from apps.judge.terminal_task import TerminalChannel, run_terminal
from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
from .models import LanguageConfig

logger = logging.getLogger(__name__)


class TerminalThrottle(UserRateThrottle):
    # Polling a terminal must not use up the quota for saving and submitting answers.
    scope = "terminal"
    rate = "240/min"


class TerminalSnapshotSerializer(serializers.Serializer):
    session = serializers.UUIDField()
    status = serializers.ChoiceField(choices=[
        "queued", "compiling", "running", "busy", "finished", "stopped", "expired", "CE", "RE", "TLE", "OLE", "SE",
    ])
    output = serializers.CharField(allow_blank=True, trim_whitespace=False)


class TerminalSerializer(serializers.Serializer):
    contest_id = serializers.UUIDField()
    action = serializers.ChoiceField(choices=["start", "poll", "input", "stop"])
    session = serializers.UUIDField(required=False)
    language = serializers.ChoiceField(choices=LanguageConfig.LANGUAGE_CHOICES, required=False)
    code = serializers.CharField(required=False, max_length=131072, trim_whitespace=False)
    line = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False, max_length=1024)

    def validate(self, attrs):
        action = attrs["action"]
        fields = {"start": {"language", "code"}, "input": {"session", "line"}}.get(action, {"session"})
        if set(attrs) != fields | {"contest_id", "action"}:
            raise serializers.ValidationError("Invalid terminal request.")
        line = attrs.get("line", "")
        if len(line.encode()) > 4095 or any(ord(ch) < 32 or ord(ch) == 127 for ch in line):
            raise serializers.ValidationError({"line": "Send one line of plain text at a time."})
        return attrs


def authorize_terminal(request, contest, problem):
    """Recheck the attempt on every operation, including reading old output."""
    user = request.user
    try:
        SubmissionAccessPolicy.enforce_problem_access(user, problem, contest, test_run=True)
    except SubmissionAccessError as exc:
        raise PermissionDenied(exc.message) from exc
    if contest.contest_type != "coding":
        raise PermissionDenied("Not a coding exam.")
    if SubmissionAccessPolicy.is_privileged(user, contest):
        return "preview", None

    participant = ContestParticipant.objects.filter(contest=contest, user=user).first()
    if (not participant or participant.exam_status != ExamStatus.IN_PROGRESS
            or not participant.started_at or not is_contest_candidate(user, contest)):
        raise PermissionDenied("Exam is not in progress.")
    active = get_active_session(contest.pk, user.pk)
    device = get_device_id(request)
    login = get_login_jti(request)
    # Proctored exams already pin the current login in CookieJWTAuthentication,
    # including renewals on the active device. Other exams use the start identity.
    if (not active or not login or device == "unknown-device" or active.get("device_id") != device
            or (not contest.cheat_detection_enabled and login != active.get("session_jti"))
            or str(active.get("participant_id")) != str(participant.pk)):
        logger.warning("terminal denied user=%s contest=%s problem=%s reason=session", user.pk, contest.pk, problem.pk)
        raise PermissionDenied("Return to your active exam device.")
    deadline = min(filter(None, (contest.end_time, contest.candidate_deadline(participant.started_at))), default=None)
    if deadline and deadline <= timezone.now():
        raise PermissionDenied("Exam time has ended.")
    scope = sha256(f"{participant.integrity_attempt_id}:{login}:{device}".encode()).hexdigest()
    return scope, deadline.timestamp() if deadline else None


def handle_terminal(request, contest, problem, data, scope, deadline):
    user = request.user
    session = str(data.get("session") or uuid4())
    ids = (str(user.pk), str(contest.pk), str(problem.pk), session, scope)
    channel = TerminalChannel(*ids)
    if data["action"] == "start":
        languages = problem.language_configs.all()
        if languages.exists() and not languages.filter(language=data["language"], is_enabled=True).exists():
            raise serializers.ValidationError({"language": "Language unavailable for this problem."})
        if not channel.start(deadline):
            logger.info("terminal busy user=%s contest=%s problem=%s", *ids[:3])
            raise Throttled(wait=2)
        try:
            run_terminal.apply_async(
                args=[*ids, data["language"], data["code"], problem.time_limit, problem.memory_limit],
                queue="terminal", expires=25, argsrepr="(terminal request redacted)",
            )
        except Exception:
            channel.finish("SE")
            raise
    return channel.exchange(data, deadline)
