"""Celery tasks for the problems app.

Judge execution requires Docker access, which only the judge workers hold.
The web process dispatches here instead of talking to Docker itself.
"""
import logging

from celery import shared_task

from .models import CodingProblem
from .test_run_service import ProblemTestRunService, TestRunSetupError

logger = logging.getLogger(__name__)


@shared_task(bind=True)
def run_problem_test_run(self, problem_id, language, source_code, report_progress=False, custom_test_cases=()):
    """
    Execute a problem test run inside a judge worker.

    Returns a JSON-serialisable envelope instead of raising, so the caller
    never has to deserialise a remote exception:
    - {"ok": True, "result": {...}}
    - {"ok": False, "code": "unsupported_language" | "judge_unavailable"}
    """
    try:
        problem = CodingProblem.objects.get(id=problem_id)
    except CodingProblem.DoesNotExist:
        logger.warning("Test run requested for missing problem_id=%s", problem_id)
        return {"ok": False, "code": "judge_unavailable"}

    try:
        progress = (lambda data: self.update_state(state="PROGRESS", meta=data)) if report_progress else None
        result = ProblemTestRunService.run(
            problem=problem,
            language=language,
            source_code=source_code,
            custom_test_cases=custom_test_cases,
            **({"on_progress": progress} if progress else {}),
        )
    except TestRunSetupError as exc:
        return {"ok": False, "code": exc.code}
    except Exception:
        logger.exception("Unexpected test run failure for problem_id=%s", problem_id)
        return {"ok": False, "code": "judge_unavailable"}

    return {"ok": True, "result": result}


@shared_task(ignore_result=True)
def run_terminal(user_id, contest_id, problem_id, session, language, code, time_limit, memory_limit):
    """Serve a single PTY without occupying the submission queues."""
    from apps.judge.terminal import TerminalJudge
    from .terminal import TerminalChannel

    channel = TerminalChannel(user_id, contest_id, problem_id, session)
    if not channel.active() or not channel.store.set(channel.key, "compiling", xx=True, ex=50):
        return
    status = "SE"
    try:
        with TerminalJudge(language) as judge:
            status = judge.interact(code, time_limit, memory_limit, channel)
    except Exception:
        logger.exception("Terminal worker failed for problem_id=%s", problem_id)
    finally:
        channel.finish(status)
