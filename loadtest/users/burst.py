"""
Burst test users — all users hit a single endpoint simultaneously.
Run with: locust -f locustfile.py --tags burst-start (or burst-submit, burst-end)
"""
import uuid

from locust import HttpUser, task, between, tag
from locust.exception import StopUser

from helpers.auth import login_student
from helpers import data as D


class _BurstBase(HttpUser):
    abstract = True
    wait_time = between(0, 0.5)

    def on_start(self):
        self.email = D.next_student_email()
        self.upload_session_id = uuid.uuid4().hex

        result = login_student(self.client, self.email, D.STUDENT_PASSWORD)
        if not result:
            raise StopUser()

        self.contest_id = D.discover_contest(self.client)
        if not self.contest_id:
            raise StopUser()


class BurstStartUser(_BurstBase):
    """200 users hit /exam/start/ simultaneously."""

    @tag("burst-start")
    @task
    def burst_start(self):
        self.client.post(
            f"/api/v1/contests/{self.contest_id}/exam/start/",
            name="/api/v1/contests/[id]/exam/start/ [BURST]",
        )
        raise StopUser()


class BurstSubmitUser(_BurstBase):
    """200 users hit /submissions/ simultaneously."""

    @tag("burst-submit")
    @task
    def burst_submit(self):
        start = self.client.post(
            f"/api/v1/contests/{self.contest_id}/exam/start/",
            name="/api/v1/contests/[id]/exam/start/",
        )
        if start.status_code not in (200, 201):
            raise StopUser()
        payload = None
        with self.client.get(
            f"/api/v1/contests/{self.contest_id}/",
            name="/api/v1/contests/[id]/",
            catch_response=True,
        ) as detail:
            if detail.status_code == 200:
                payload = D.random_submission_payload(
                    self.contest_id, detail.json().get("problems", [])
                )
                if not payload:
                    detail.failure("No coding problems found in the selected contest")
        if not payload:
            raise StopUser()
        with self.client.post(
            "/api/v1/submissions/",
            json=payload,
            name="/api/v1/submissions/ [BURST]",
            catch_response=True,
        ) as submit_resp:
            if submit_resp.status_code in (200, 201, 202):
                submit_resp.success()
            else:
                submit_resp.failure(
                    f"submit failed: {submit_resp.status_code} {(submit_resp.text or '')[:120]}"
                )
        raise StopUser()


class BurstEndUser(_BurstBase):
    """200 users hit /exam/end/ simultaneously."""

    @tag("burst-end")
    @task
    def burst_end(self):
        self.client.post(f"/api/v1/contests/{self.contest_id}/exam/start/",
                         name="/api/v1/contests/[id]/exam/start/")
        self.client.post(
            f"/api/v1/contests/{self.contest_id}/exam/end/",
            json={
                "submit_reason": "burst_test",
                "upload_session_id": self.upload_session_id,
            },
            name="/api/v1/contests/[id]/exam/end/ [BURST]",
        )
        raise StopUser()
