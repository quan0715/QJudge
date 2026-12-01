"""Paper exam user with autosave and periodic question refresh."""
import time

from locust import task

from users.exam import ExamUser


class PaperExamUser(ExamUser):
    submit_reason = "paper_exam_loadtest_complete"
    _last_refresh_at = 0.0

    @task(6)
    def autosave_answer(self):
        self.save_answer()

    @task(1)
    def refresh_contest_info(self):
        """Occasionally refresh contest/question context while answering."""
        if not self.exam_started:
            return
        now = time.time()
        if now - self._last_refresh_at < 20:
            return
        self._last_refresh_at = now
        self.refresh_exam_context()
