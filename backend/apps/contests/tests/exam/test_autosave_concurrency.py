"""Compare same-exam saves under the old and new lock scopes on PostgreSQL."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from statistics import median, quantiles
from threading import Barrier
from time import perf_counter
from unittest.mock import patch

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import Contest, ContestParticipant, ExamAnswer, ExamQuestion
from apps.contests.services import exam_schedule
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates
from apps.contests.views import exam_answer
from apps.users.models import User


@pytest.fixture
def paper(transactional_db):
    now = timezone.now()
    teacher = User.objects.create_user(username="save_teacher", email="teacher@save.test", role="teacher")
    contest = create_contest_in_classroom(
        owner=teacher, name="Concurrent saves", contest_type="paper_exam", status="published",
        start_time=now - timedelta(minutes=5), end_time=now + timedelta(hours=1),
    )
    question = ExamQuestion.objects.create(contest=contest, question_type="essay", prompt="Explain", score=5, order=1)
    students = [User.objects.create_user(username=f"s{i}", email=f"s{i}@save.test") for i in range(8)]
    enrol_candidates(contest, *students)
    for user in students:
        ContestParticipant.objects.create(contest=contest, user=user, started_at=now, exam_status="in_progress")
    return contest, question, students


def save(contest, question, user, text):
    client = APIClient()
    client.force_authenticate(user=user)
    return client.post(f"/api/v1/contests/{contest.pk}/exam-answers/submit/",
                       {"question_id": str(question.pk), "answer": {"text": text}}, format="json")


def test_concurrent_autosave(paper, capsys):
    contest, question, students = paper
    shared = exam_schedule.share_exam_lock

    def exclusive(pk):
        row = Contest.objects.select_for_update().get(pk=pk)
        exam_schedule.lock_exam_runs(pk)
        return row

    def legacy_save(participant, question, answer):
        row, created = ExamAnswer.objects.update_or_create(
            participant=participant, question=question, defaults={"answer": answer},
        )
        row.auto_grade()
        row.save()
        return row, created

    def burst(lock, phase):
        start = Barrier(len(students), timeout=30)

        def worker(user):
            try:
                start.wait()
                before = perf_counter()
                response = save(contest, question, user, f"{phase}-{user.pk}")
                assert response.status_code in (200, 201), response.data
                return (perf_counter() - before) * 1000
            finally:
                connection.close()

        writer = legacy_save if lock is exclusive else exam_answer.save_locked_answer
        with patch.object(exam_schedule, "share_exam_lock", lock), patch.object(exam_answer, "save_locked_answer", writer):
            times = list(pool.map(worker, students))
        rows = ExamAnswer.objects.filter(question=question).values_list("participant__user_id", "answer")
        assert dict(rows) == {s.pk: {"text": f"{phase}-{s.pk}"} for s in students}
        return times

    with ThreadPoolExecutor(max_workers=len(students)) as pool:
        # All users must reach the write concurrently, not just eventually.
        reached = Barrier(len(students), timeout=15)

        def overlap(pk):
            row = shared(pk)
            reached.wait()
            return row

        burst(overlap, "warmup")
        samples = {"exclusive": [], "shared": []}
        for i in range(10):
            modes = [("exclusive", exclusive), ("shared", shared)]
            for name, lock in modes[::1 if i % 2 == 0 else -1]:
                samples[name].extend(burst(lock, f"{name}-{i}"))
        with capsys.disabled():
            for name, times in samples.items():
                print(f"Autosave {name} n={len(times)} p50={median(times):.1f}ms "
                      f"p95={quantiles(times, n=20, method='inclusive')[18]:.1f}ms", flush=True)


@pytest.mark.parametrize("event", ["submitted", "deadline"])
def test_save_rechecks_after_waiting_for_lock(paper, event):
    contest, question, students = paper
    shared = exam_schedule.share_exam_lock

    def changed(pk):
        if event == "submitted":
            ContestParticipant.objects.filter(contest=contest, user=students[0]).update(exam_status="submitted")
        else:
            Contest.objects.filter(pk=pk).update(end_time=timezone.now())
        return shared(pk)

    with patch.object(exam_schedule, "share_exam_lock", changed):
        response = save(contest, question, students[0], "late")
    assert response.status_code == 400, response.data
    assert not ExamAnswer.objects.filter(question=question).exists()
