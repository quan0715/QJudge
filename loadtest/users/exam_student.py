"""Student lifecycle with coding submissions and standings reads."""
from locust import task

from helpers import data as D
from users.exam import ExamUser


class ExamStudentUser(ExamUser):
    @task(3)
    def save_exam_answer(self):
        self.save_answer()

    @task(1)
    def submit_code(self):
        """Submit code for a random coding problem."""
        if not self.exam_started or not self.contest_problems:
            return
        payload = D.random_submission_payload(self.contest_id, self.contest_problems)
        if payload:
            self.client.post(
                "/api/v1/submissions/",
                json=payload,
                name="/api/v1/submissions/",
            )

    @task(1)
    def view_standings(self):
        """View scoreboard."""
        if not self.contest_id:
            return
        self.client.get(
            f"/api/v1/contests/{self.contest_id}/standings/",
            name="/api/v1/contests/[id]/standings/",
        )
