"""Shared student setup for the paper and coding exam scenarios."""
import logging
import uuid

from locust import HttpUser, between
from locust.exception import StopUser

from helpers import data as D
from helpers.auth import login_student


class ExamUser(HttpUser):
    abstract = True
    wait_time = between(2, 5)
    weight = 10
    submit_reason = "loadtest_complete"

    def on_start(self):
        self.exam_started = False
        self.exam_questions = []
        self.contest_problems = []
        self.upload_session_id = uuid.uuid4().hex
        email = D.next_student_email()
        if not login_student(self.client, email, D.STUDENT_PASSWORD):
            raise StopUser()
        self.contest_id = D.discover_contest(self.client)
        if not self.contest_id:
            logging.error("Contest %r not found for %s", D.CONTEST_NAME, email)
            raise StopUser()
        with self.client.post(
            f"/api/v1/contests/{self.contest_id}/exam/start/",
            name="/api/v1/contests/[id]/exam/start/",
            catch_response=True,
        ) as resp:
            if resp.status_code in (200, 201):
                self.exam_started = True
            else:
                message = resp.text.lower()
                if (resp.status_code == 400 and "already finished this exam" in message
                        or resp.status_code == 409 and "active for this exam session" in message):
                    resp.success()
                else:
                    resp.failure(f"start failed: {resp.status_code}")
        if not self.exam_started:
            raise StopUser()
        self.refresh_exam_context()

    def refresh_exam_context(self):
        resp = self.client.get(
            f"/api/v1/contests/{self.contest_id}/", name="/api/v1/contests/[id]/",
        )
        if resp.status_code != 200:
            return
        detail = resp.json()
        self.contest_problems = detail.get("problems", [])
        if detail.get("contest_type") == "paper_exam":
            resp = self.client.get(
                f"/api/v1/contests/{self.contest_id}/exam-questions/",
                name="/api/v1/contests/[id]/exam-questions/",
            )
            if resp.status_code == 200:
                result = resp.json()
                self.exam_questions = result if isinstance(result, list) else result.get("results", [])

    def save_answer(self):
        payload = D.random_exam_answer_payload(self.exam_questions)
        if payload:
            self.client.post(
                f"/api/v1/contests/{self.contest_id}/exam-answers/submit/",
                json=payload,
                name="/api/v1/contests/[id]/exam-answers/submit/",
            )

    def on_stop(self):
        if self.exam_started:
            self.client.post(
                f"/api/v1/contests/{self.contest_id}/exam/end/",
                json={"submit_reason": self.submit_reason, "upload_session_id": self.upload_session_id},
                name="/api/v1/contests/[id]/exam/end/",
            )
