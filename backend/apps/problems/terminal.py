"""Short-lived, account- and problem-scoped communication with terminal workers."""
from functools import lru_cache
from uuid import uuid4

from django.conf import settings
from redis import Redis
from rest_framework import serializers
from rest_framework.exceptions import Throttled
from rest_framework.throttling import UserRateThrottle

from .models import LanguageConfig

LIVE = {"queued", "compiling", "running"}
LEASE = 15
TTL = 180


@lru_cache(maxsize=1)
def terminal_store():
    return Redis.from_url(settings.CELERY_BROKER_URL, socket_timeout=3, socket_connect_timeout=3)


class TerminalThrottle(UserRateThrottle):
    # Polling a terminal must not use up the quota for saving and submitting answers.
    scope = "terminal"
    rate = "240/min"


class TerminalSnapshotSerializer(serializers.Serializer):
    session = serializers.UUIDField()
    status = serializers.ChoiceField(choices=[
        "queued", "compiling", "running", "finished", "stopped", "expired", "CE", "RE", "TLE", "OLE", "SE",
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


class TerminalChannel:
    def __init__(self, user_id, contest_id, problem_id, session):
        self.store = terminal_store()
        self.owner = f"qjudge:terminal:{user_id}"
        self.session = str(session)
        self.key = f"{self.owner}:{contest_id}:{problem_id}:{self.session}"
        self.lease = self.key + ":lease"
        self.stdin = self.key + ":in"
        self.stdout = self.key + ":out"

    def start(self):
        if not self.store.set(self.owner + ":start", 1, ex=2, nx=True):
            raise Throttled(wait=2)
        with self.store.pipeline() as pipe:
            pipe.set(self.owner, self.session, ex=TTL)
            pipe.set(self.key, "queued", ex=30)
            pipe.set(self.lease, 1, ex=LEASE)
            pipe.execute()

    def active(self):
        owner, lease = self.store.mget(self.owner, self.lease)
        return owner == self.session.encode() and bool(lease)

    def running(self):
        self.store.set(self.key, "running", ex=TTL)

    def read(self):
        return self.store.lpop(self.stdin)

    def write(self, chunk):
        with self.store.pipeline() as pipe:
            pipe.append(self.stdout, chunk)
            pipe.expire(self.stdout, TTL)
            pipe.execute()

    def stop(self):
        self.store.delete(self.lease, self.stdin)

    def finish(self, status):
        self.store.set(self.key, status, ex=60)
        self.stop()
        self.store.expire(self.stdout, 60)

    def exchange(self, data):
        state, output = self.store.mget(self.key, self.stdout)
        status = state.decode() if state else "expired"
        if status in LIVE:
            if data["action"] == "stop" or not self.active():
                self.stop()
                status = "stopped"
            else:
                self.store.expire(self.lease, LEASE)
                if data["action"] == "input" and status == "running":
                    if self.store.llen(self.stdin) >= 32:
                        raise Throttled(wait=1)
                    with self.store.pipeline() as pipe:
                        pipe.rpush(self.stdin, data["line"].encode() + b"\n")
                        pipe.expire(self.stdin, LEASE)
                        pipe.execute()
        return {
            "session": self.session,
            "status": status,
            "output": (output or b"").decode("utf-8", "replace").replace("\r\n", "\n"),
        }


def handle_terminal(user, contest, problem, data):
    from .tasks import run_terminal

    channel = TerminalChannel(user.pk, contest.pk, problem.pk, data.get("session") or uuid4())
    if data["action"] == "start":
        languages = problem.language_configs.all()
        if languages.exists() and not languages.filter(language=data["language"], is_enabled=True).exists():
            raise serializers.ValidationError({"language": "Language unavailable for this problem."})
        channel.start()
        try:
            run_terminal.apply_async(
                args=[str(user.pk), str(contest.pk), str(problem.pk), channel.session,
                      data["language"], data["code"], problem.time_limit, problem.memory_limit],
                queue="terminal", expires=25,
            )
        except Exception:
            channel.stop()
            raise
    return channel.exchange(data)
