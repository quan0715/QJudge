"""Bounded admission and short-lived I/O. This worker needs Redis, never Docker or the DB."""
import logging
import time
from functools import lru_cache

from celery import shared_task
from django.conf import settings
from redis import Redis
from rest_framework.exceptions import Throttled

from .terminal_protocol import MAX_SESSIONS, run_in_sandbox

logger = logging.getLogger(__name__)
LIVE = {"queued", "compiling", "running"}
LEASE = 10
TTL = 210
SUBMISSIONS = "high_priority"
SLOTS = "qjudge:terminal:slots"


@lru_cache(maxsize=1)
def terminal_store():
    return Redis.from_url(settings.CELERY_BROKER_URL, socket_timeout=3, socket_connect_timeout=3)


# Reserve both the user and a global slot before enqueuing. Redis time makes the
# bound independent of web/worker clock skew. Unclaimed reservations expire early.
_RESERVE = """
local now = tonumber(redis.call('TIME')[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0
   or redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2])
   or redis.call('LLEN', KEYS[6]) > 0 then return 0 end
redis.call('ZADD', KEYS[1], now + 30, ARGV[1])
redis.call('SET', KEYS[2], ARGV[1], 'EX', 30)
redis.call('SET', KEYS[3], 1, 'EX', 2)
redis.call('SET', KEYS[4], 'queued', 'EX', 30)
redis.call('SET', KEYS[5], 1, 'PX', ARGV[3])
return 1
"""

_CLAIM = """
if redis.call('GET', KEYS[2]) ~= ARGV[1] or redis.call('GET', KEYS[3]) ~= 'queued'
   or redis.call('EXISTS', KEYS[4]) == 0 then return 0 end
local busy = redis.call('LLEN', KEYS[5]) > 0
local now = tonumber(redis.call('TIME')[1])
redis.call('ZADD', KEYS[1], now + tonumber(ARGV[2]), ARGV[1])
redis.call('EXPIRE', KEYS[2], ARGV[2])
redis.call('SET', KEYS[3], 'compiling', 'EX', ARGV[2])
if busy then return -1 end
return 1
"""

_RELEASE = """
if redis.call('GET', KEYS[2]) == ARGV[1] then redis.call('DEL', KEYS[2]) end
redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2], 'EX', 60)
redis.call('DEL', KEYS[4], KEYS[5])
redis.call('EXPIRE', KEYS[6], 60)
"""

_STOP = """
redis.call('DEL', KEYS[4], KEYS[5])
local state = redis.call('GET', KEYS[3])
if state == 'queued' then
    if redis.call('GET', KEYS[2]) == ARGV[1] then redis.call('DEL', KEYS[2]) end
    redis.call('ZREM', KEYS[1], ARGV[1])
end
if state == 'queued' or state == 'running' or state == 'compiling' then
    redis.call('SET', KEYS[3], ARGV[2], 'EX', 60)
end
"""

_INPUT = """
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if redis.call('LLEN', KEYS[2]) >= 32 then return -1 end
redis.call('RPUSH', KEYS[2], ARGV[1])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return 1
"""


def lease_ms(deadline):
    return LEASE * 1000 if deadline is None else max(1, int(min(LEASE, deadline - time.time()) * 1000))


class TerminalChannel:
    def __init__(self, user_id, contest_id, problem_id, session, scope):
        self.store = terminal_store()
        self.owner = f"qjudge:terminal:{user_id}"
        self.session = str(session)
        self.output_bytes = 0
        self.key = f"{self.owner}:{contest_id}:{problem_id}:{scope}:{self.session}"
        self.lease = self.key + ":lease"
        self.stdin = self.key + ":in"
        self.stdout = self.key + ":out"

    def start(self, deadline):
        return self.store.eval(_RESERVE, 6, SLOTS, self.owner, self.owner + ":start", self.key,
                               self.lease, SUBMISSIONS, self.session, MAX_SESSIONS, lease_ms(deadline))

    def claim(self):
        return self.store.eval(_CLAIM, 5, SLOTS, self.owner, self.key, self.lease, SUBMISSIONS, self.session, TTL)

    def active(self):
        owner, lease = self.store.mget(self.owner, self.lease)
        return owner == self.session.encode() and bool(lease)

    def running(self):
        self.store.set(self.key, "running", ex=TTL)

    def read(self):
        return self.store.lpop(self.stdin)

    def write(self, chunk):
        self.output_bytes += len(chunk)
        with self.store.pipeline() as pipe:
            pipe.append(self.stdout, chunk)
            pipe.expire(self.stdout, TTL)
            pipe.execute()

    def stop(self, reason="stopped"):
        self.store.eval(_STOP, 5, SLOTS, self.owner, self.key, self.lease, self.stdin, self.session, reason)

    def finish(self, status):
        self.store.eval(_RELEASE, 6, SLOTS, self.owner, self.key, self.lease, self.stdin,
                        self.stdout, self.session, status)

    def exchange(self, data, deadline):
        state, output = self.store.mget(self.key, self.stdout)
        status = state.decode() if state else "expired"
        if status in LIVE:
            if data["action"] == "stop" or not self.active():
                status = "stopped" if data["action"] == "stop" else "expired"
                self.stop(status)
            else:
                self.store.pexpire(self.lease, lease_ms(deadline))
                if data["action"] == "input" and status == "running":
                    accepted = self.store.eval(_INPUT, 2, self.lease, self.stdin, data["line"].encode() + b"\n", LEASE)
                    if accepted < 0:
                        raise Throttled(wait=1)
        return {
            "session": self.session,
            "status": status,
            "output": (output or b"").decode("utf-8", "replace").replace("\r\n", "\n"),
        }


@shared_task(ignore_result=True)
def run_terminal(user_id, contest_id, problem_id, session, scope, language, code, time_limit, memory_limit):
    channel = TerminalChannel(user_id, contest_id, problem_id, session, scope)
    claim = channel.claim()
    if claim == 0:
        return
    started = time.monotonic()
    status = "SE"
    stats = {}
    logger.info("terminal start user=%s contest=%s problem=%s session=%s language=%s",
                user_id, contest_id, problem_id, session, language)
    try:
        if claim < 0:
            status = "busy"
        else:
            status, stats = run_in_sandbox(channel, language, code, time_limit, memory_limit)
            if status == "stopped" and channel.store.get(channel.key) != b"stopped":
                status = "expired"
    except Exception:
        logger.exception("Terminal worker failed session=%s", session)
    finally:
        logger.info("terminal end user=%s contest=%s problem=%s session=%s status=%s elapsed_ms=%s "
                    "output_bytes=%s cpu_ms=%s peak_bytes=%s", user_id, contest_id, problem_id,
                    session, status, round((time.monotonic() - started) * 1000), channel.output_bytes,
                    stats.get("cpu_ms"), stats.get("peak_bytes"))
        channel.finish(status)
