"""
Locust entrypoint — imports all User classes.

Usage:
  # Smoke test (headless, 5 users)
  LT_CONTEST_NAME="Load Test Coding" locust -f locustfile.py ExamStudentUser --users 5 --spawn-rate 5 --run-time 2m --headless --host http://localhost:8080

  # Full ramp-up with Web UI
  LT_CONTEST_NAME="Load Test Coding" locust -f locustfile.py ExamStudentUser --host http://localhost:8080

  # Burst tests (recommended dedicated files)
  locust -f locust_burst_start.py --users 5 --spawn-rate 5 --run-time 2m --headless --host http://localhost:8080
"""

# Main exam lifecycle user
from users.exam_student import ExamStudentUser  # noqa: F401

# Burst test users (use --tags to select)
from users.burst import BurstStartUser, BurstSubmitUser, BurstEndUser  # noqa: F401
from safety import enforce_safety_limits  # noqa: F401

# Stepped load shape (auto ramp-up) — uncomment to enable
# from shapes import SteppedLoadShape  # noqa: F401
