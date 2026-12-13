"""Minimal Celery/runner settings. No database, application credentials or web apps."""
from pathlib import Path
import os
import secrets

BASE_DIR = Path(__file__).resolve().parents[2]
SECRET_KEY = secrets.token_hex(32)
INSTALLED_APPS = []
CELERY_BROKER_URL = os.environ.get("REDIS_URL")
CELERY_IMPORTS = ("apps.judge.terminal_task",)
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_IGNORE_RESULT = True

DOCKER_IMAGE_JUDGE = os.environ.get("DOCKER_IMAGE_JUDGE")
DOCKER_JUDGE_PLATFORM = os.environ.get("DOCKER_JUDGE_PLATFORM") or None
DOCKER_JUDGE_PIDS_LIMIT = 64
DOCKER_JUDGE_TMPFS_SIZE = "100M"
DOCKER_JUDGE_TIMEOUT = 8
DOCKER_SECCOMP_PROFILE = BASE_DIR / "judge/seccomp_profiles/cpp.json"
REQUIRE_JUDGE_SECCOMP = True
