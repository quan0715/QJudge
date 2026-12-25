from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.contests.access_policy import ContestAccessPolicy
from apps.contests.exporters.dto import ParticipantDTO
from apps.contests.exporters.renderers.student_report import StudentReportRenderer
from apps.contests.models import Contest, ContestParticipant
from apps.contests.permissions import get_contest_permissions
from apps.contests.serializers import ContestCreateUpdateSerializer
from apps.contests.views.contest import ContestViewSet
from apps.contests.services.exam_schedule import reconcile_integrity_once
from apps.contests.tests import bind_problem_to_contest
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates
from apps.problems.models import CodingProblem
from apps.submissions.models import Submission
from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
from apps.users.models import User


@pytest.fixture
def exam(db):
    now = timezone.now()
    owner = User.objects.create_user(username="teacher", role="teacher")
    return create_contest_in_classroom(
        name="Review", owner=owner, contest_type="coding", status="published",
        start_time=now - timedelta(minutes=20), end_time=now + timedelta(minutes=4),
        individual_duration_minutes=5, allow_multiple_joins=True,
    )


def student(exam, name):
    user = User.objects.create_user(username=name, email=f"{name}@example.org", role="student")
    enrol_candidates(exam, user)
    return user


def test_only_expired_student_is_collected_without_monitoring(exam):
    now = timezone.now()
    early, late = [ContestParticipant.objects.create(
        contest=exam, user=student(exam, name), started_at=now - timedelta(minutes=minutes),
        exam_status="in_progress",
    ) for name, minutes in (("early", 6), ("late", 2))]
    with pytest.raises(SubmissionAccessError):
        SubmissionAccessPolicy.enforce_contest_submission(early.user, exam)
    assert not SubmissionAccessPolicy.enforce_contest_submission(late.user, exam)
    assert reconcile_integrity_once(now)["submitted"] == 1
    assert reconcile_integrity_once(now)["submitted"] == 0
    early.refresh_from_db()
    late.refresh_from_db()
    assert early.exam_status == "submitted"
    assert early.left_at == early.started_at + timedelta(minutes=5)
    assert late.exam_status == "in_progress"


def test_start_and_reentry_keep_deadline_after_last_start(exam):
    client = APIClient()
    user = student(exam, "candidate")
    client.force_authenticate(user)
    path = f"/api/v1/contests/{exam.pk}/exam/start/"
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 400, response.data
    assert not exam.registrations.exists()
    exam.end_time += timedelta(minutes=2)
    exam.save()
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 200, response.data
    attempt = exam.registrations.get()
    assert response.data["deadline_at"] == attempt.started_at + timedelta(minutes=5)
    attempt.started_at -= timedelta(minutes=2)
    attempt.exam_status = "submitted"
    attempt.save()
    exam.end_time -= timedelta(minutes=2)
    exam.save()
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 200, response.data
    assert response.data["deadline_at"] == attempt.started_at + timedelta(minutes=5)
    detail = client.get(f"/api/v1/contests/{exam.pk}/")
    assert detail.status_code == 200, detail.data
    assert detail.data["individual_duration_minutes"] == 5
    assert detail.data["deadline_at"] == response.data["deadline_at"]
    attempt.started_at -= timedelta(minutes=4)
    attempt.exam_status = "submitted"
    attempt.save()
    assert client.post(path, {}, format="json").status_code == 400


def test_create_and_validate_individual_schedule(exam):
    client = APIClient()
    client.force_authenticate(exam.owner)
    classroom = exam.classroom_bindings.get().classroom
    url = f"/api/v1/classrooms/{classroom.uuid}/contests/"
    data = {"name": "review", "contest_type": "coding", "individual_duration_minutes": 90}
    assert client.post(url, {**data, "contest_type": "paper_exam"}, format="json").status_code == 400
    assert client.post(url, {**data, "individual_duration_minutes": 0}, format="json").status_code == 400
    result = client.post(url, data, format="json")
    assert result.status_code == 201, result.data
    created = type(exam).objects.get(name="review")
    assert created.individual_duration_minutes == 90
    path = f"/api/v1/contests/{created.pk}/"
    now = timezone.now()
    window = {"start_time": now.isoformat(), "end_time": (now + timedelta(minutes=90)).isoformat()}
    assert client.patch(path, window, format="json").status_code == 400
    assert client.patch(path, {"individual_duration_minutes": None}, format="json").status_code == 200
    assert client.patch(f"/api/v1/contests/{exam.pk}/", {"individual_duration_minutes": 9}, format="json").status_code == 400
    result = client.patch(path, {**window, "individual_duration_minutes": 60, "status": "published"}, format="json")
    assert result.status_code == 200, result.data
    created.refresh_from_db()
    assert created.individual_duration_minutes == 60


def test_timeout_does_not_drain_shared_monitoring(exam):
    from apps.contests.services.exam_schedule import finalize_due_exam
    from apps.contests.services.integrity_sessions import ensure_resident_session

    exam.cheat_detection_enabled = True
    exam.save()
    run = ensure_resident_session(exam.pk)
    now = timezone.now()
    for name, minutes in (("early", 6), ("late", 2)):
        ContestParticipant.objects.create(
            contest=exam, user=student(exam, name), started_at=now - timedelta(minutes=minutes),
            exam_status="in_progress",
        )
    assert finalize_due_exam(exam.pk, now=now) == 1
    run.refresh_from_db()
    assert run.session_state in ("prepared", "active")
    assert finalize_due_exam(exam.pk, now=exam.end_time) == 1
    run.refresh_from_db()
    assert run.session_state == "draining"


@pytest.mark.parametrize("role", ["participant", "owner"])
@pytest.mark.parametrize("minutes, visible", [(3, False), (None, True)])
def test_standings_visibility_after_exam(role, minutes, visible):
    contest = Contest(
        status="published", individual_duration_minutes=minutes,
        end_time=timezone.now() - timedelta(hours=1),
        scoreboard_visible_during_contest=True,
    )
    request = Mock()
    view = Mock(action="standings")
    with patch("apps.contests.access_policy.get_contest_scope_role", return_value=role):
        assert ContestAccessPolicy().has_object_permission(request, view, contest) is (visible or role == "owner")
    with patch("apps.contests.permissions.get_contest_scope_role", return_value=role):
        assert get_contest_permissions(request.user, contest)["can_view_full_scoreboard"] is visible


@pytest.mark.parametrize("minutes, show_rank", [(3, False), (None, True)])
def test_student_report_keeps_scores_without_ranking_any_attempt(minutes, show_rank):
    renderer = StudentReportRenderer(Contest(individual_duration_minutes=minutes), User(id=1))
    service = renderer.data_service
    service.get_participants = Mock(return_value=[ParticipantDTO(user_id=1, username="student")])
    service.get_contest_problems = Mock(return_value=[])
    service._ordered_submissions = Mock(return_value=Submission.objects.none())
    standings = service.calculate_standings(1)
    assert standings.rank == (1 if show_rank else None)
    assert standings.user_stats.total_score == 0
    cards = renderer._render_score_cards()
    assert '#1' not in cards
    assert cards.count('class="score-card"') == 3


def test_individual_problem_list_requires_actual_start(exam):
    problem = CodingProblem.objects.create(slug="review-task", created_by=exam.owner)
    bind_problem_to_contest(exam, problem)
    user = student(exam, "candidate")
    client = APIClient()
    path = f"/api/v1/contests/{exam.pk}/"

    def check_lists(viewer, count):
        client.force_authenticate(viewer)
        detail = client.get(path)
        listing = client.get(path + "problems/")
        assert detail.status_code == listing.status_code == 200
        assert len(detail.data["problems"]) == count
        rows = listing.data
        assert len(rows["results"] if isinstance(rows, dict) else rows) == count

    check_lists(exam.owner, 1)
    check_lists(user, 0)
    participant = ContestParticipant.objects.create(contest=exam, user=user)
    check_lists(user, 0)
    participant.started_at = timezone.now()
    participant.exam_status = "in_progress"
    participant.save()
    check_lists(user, 1)


def test_earlier_unfinished_submission_delays_individual_score(exam):
    problem = CodingProblem.objects.create(slug="review-task", created_by=exam.owner)
    bind_problem_to_contest(exam, problem)
    user = student(exam, "candidate")
    ContestParticipant.objects.create(
        contest=exam, user=user, started_at=timezone.now(), exam_status="submitted",
    )
    args = dict(contest=exam, problem=problem, user=user, language="python", code="print(1)")
    earlier = Submission.objects.create(**args, status="pending")
    Submission.objects.create(**args, status="WA")
    client = APIClient()
    client.force_authenticate(user)
    path = f"/api/v1/contests/{exam.pk}/"
    classroom = exam.classroom_bindings.get().classroom
    results_path = f"/api/v1/classrooms/{classroom.uuid}/my-results/"
    for verdict in ("pending", "judging"):
        earlier.status = verdict
        earlier.save()
        result = client.get(results_path).json()["data"][0]
        assert result["judging"] and result["score"] is None
        item = client.get(path).data["problems"][0]
        assert item["user_status"] == "judging" and item["user_score"] is None
        assert client.get(path + "my_report/").status_code == 409

    earlier.status = "AC"
    earlier.score = 100
    earlier.save()
    result = client.get(results_path).json()["data"][0]
    assert not result["judging"] and result["score"] == 100
    item = client.get(path).data["problems"][0]
    assert item["user_status"] == "AC" and item["user_score"] == 100


def test_timing_switch_preserves_visible_cutoff_until_first_student_attempt(exam):
    client = APIClient()
    client.force_authenticate(exam.owner)
    path = f"/api/v1/contests/{exam.pk}/"
    cutoff = exam.candidate_deadline(None)
    ContestParticipant.objects.create(
        contest=exam, user=exam.owner, started_at=timezone.now(), exam_status="submitted",
    )
    candidate = ContestParticipant.objects.create(contest=exam, user=student(exam, "checked-in"))
    assert client.get(path).data["permissions"]["can_change_timing"]
    for minutes in (None, 3):
        response = client.patch(path, {"individual_duration_minutes": minutes}, format="json")
        assert response.status_code == 200, response.data
        exam.refresh_from_db()
        assert exam.candidate_deadline(None) == cutoff
        assert exam.individual_duration_minutes == minutes
        assert exam.status == "published"
    candidate.started_at = timezone.now()
    candidate.exam_status = "submitted"
    candidate.save()
    assert not client.get(path).data["permissions"]["can_change_timing"]
    assert client.patch(path, {"individual_duration_minutes": None}, format="json").status_code == 400
    exam.refresh_from_db()
    assert exam.individual_duration_minutes == 3


def test_fixed_exam_with_an_active_student_cannot_switch(exam):
    exam.individual_duration_minutes = None
    exam.save()
    ContestParticipant.objects.create(
        contest=exam, user=student(exam, "active"), started_at=timezone.now(), exam_status="in_progress",
    )
    client = APIClient()
    client.force_authenticate(exam.owner)
    path = f"/api/v1/contests/{exam.pk}/"
    assert client.patch(path, {"individual_duration_minutes": 3}, format="json").status_code == 400
    exam.refresh_from_db()
    assert exam.individual_duration_minutes is None


def test_switch_rechecks_the_schedule_and_attempts_under_lock(exam):
    view = ContestViewSet()
    view.request = SimpleNamespace(user=exam.owner)
    switch = ContestCreateUpdateSerializer(exam, data={"individual_duration_minutes": None}, partial=True)
    switch.is_valid(raise_exception=True)
    cutoff = timezone.now() + timedelta(hours=1)
    type(exam).objects.filter(pk=exam.pk).update(end_time=cutoff + timedelta(minutes=5))
    view.perform_update(switch)
    exam.refresh_from_db()
    assert exam.end_time == cutoff

    switch = ContestCreateUpdateSerializer(exam, data={"individual_duration_minutes": 3}, partial=True)
    switch.is_valid(raise_exception=True)
    ContestParticipant.objects.create(
        contest=exam, user=student(exam, "started"), started_at=timezone.now(), exam_status="in_progress",
    )
    with pytest.raises(ValidationError):
        view.perform_update(switch)
    exam.refresh_from_db()
    assert exam.individual_duration_minutes is None
    assert exam.end_time == cutoff


def test_student_start_locks_schedule_after_promotion_and_reset(exam):
    from apps.classrooms.models import ClassroomMember
    from apps.contests.services.participant_state import reset_participant_exam_record

    exam.end_time += timedelta(minutes=10)
    exam.save()
    candidate = student(exam, "new-assistant")
    client = APIClient()
    client.force_authenticate(candidate)
    path = f"/api/v1/contests/{exam.pk}/"
    assert client.post(path + "exam/start/", {}, format="json", HTTP_X_DEVICE_ID="one").status_code == 200
    attempt = exam.registrations.get(user=candidate)
    assert attempt.started_as_student is True
    ClassroomMember.objects.filter(user=candidate).update(role="ta")
    client.force_authenticate(exam.owner)
    assert not client.get(path).data["permissions"]["can_change_timing"]
    reset_participant_exam_record(attempt, activity_user=exam.owner, activity_details="reset")
    assert client.patch(path, {"individual_duration_minutes": None}, format="json").status_code == 400


def test_stale_edit_cannot_reverse_schedule_switch(exam):
    client = APIClient()
    client.force_authenticate(exam.owner)
    path = f"/api/v1/contests/{exam.pk}/"
    original = client.get(path).data["schedule_revision"]
    for minutes in (None, 3):
        changed = client.patch(path, {
            "expected_schedule_revision": original, "individual_duration_minutes": minutes,
        }, format="json")
        assert changed.status_code == 200
        stale = {"expected_schedule_revision": original, "end_time": exam.end_time.isoformat()}
        if minutes is None:
            stale["individual_duration_minutes"] = 5
        assert client.patch(path, stale, format="json").status_code == 409
        exam.refresh_from_db()
        assert exam.individual_duration_minutes == minutes
        assert exam.schedule_revision == changed.data["schedule_revision"] == original + 1
        original = exam.schedule_revision


@pytest.mark.parametrize("personal", [False, True])
def test_coding_report_waits_for_verdict_and_correct_deadline(exam, personal, settings):
    from django.core import mail
    from apps.contests.services.exam_submission import finalize_submission
    from apps.contests.tasks import deliver_submission_email

    settings.EMAIL_MODE = "external"
    settings.STAGING_MAIL_ALLOWLIST = None
    settings.FRONTEND_URL = "https://edu.example.test/"
    if not personal:
        exam.individual_duration_minutes = None
        exam.save(update_fields=["individual_duration_minutes"])
    now = timezone.now()
    user = student(exam, "recipient")
    student(exam, "absent")
    attempt = ContestParticipant.objects.create(
        contest=exam, user=user, started_at=now - timedelta(minutes=1), exam_status="in_progress",
    )
    problem = CodingProblem.objects.create(slug="coding-report", created_by=exam.owner)
    bind_problem_to_contest(exam, problem)
    submission = Submission.objects.create(
        contest=exam, problem=problem, user=user, language="cpp", code="int main() {}", status="pending",
    )
    with patch.object(deliver_submission_email, "delay") as send:
        finalize_submission(attempt, submit_reason="Hand in")
        reconcile_integrity_once(now)
        send.assert_not_called()
        if not personal:
            assert not exam.report_includes_grading
            proof = StudentReportRenderer(exam, user, include_grading=False).render_html()
            assert "交卷證明" in proof and 'class="score-card"' not in proof
            submission.status = "judging"
            submission.save(update_fields=["status"])
            reconcile_integrity_once(exam.end_time)
            exam.refresh_from_db()
            assert not exam.results_published
            send.assert_not_called()
        submission.status = "AC"
        submission.save(update_fields=["status"])
        due = now if personal else exam.end_time
        reconcile_integrity_once(due)
        reconcile_integrity_once(due)
        send.assert_called_once()
        assert send.call_args.args[0] == attempt.pk
        exam.refresh_from_db()
        assert exam.results_published is (not personal)

    with patch("apps.contests.services.export_service.render_student_report_pdf", return_value=b"%PDF") as render:
        deliver_submission_email.run(*send.call_args.args)
        assert render.call_args.kwargs == {"include_grading": True, "staff_copy": False}
    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert message.to == [user.email]
    assert message.attachments[0].filename == "QJudge-作答報告.pdf"
    classroom = exam.classroom_bindings.get().classroom
    url = f"https://edu.example.test/classrooms/{classroom.uuid}/contest/{exam.pk}/report"
    assert url in message.body and url in message.alternatives[0].content


def test_fixed_unmonitored_early_handin_and_broker_retry(exam, settings):
    from apps.contests.services.exam_submission import finalize_submission

    settings.EMAIL_MODE = "external"
    exam.individual_duration_minutes = None
    exam.cheat_detection_enabled = False
    exam.save()
    attempt = ContestParticipant.objects.create(
        contest=exam, user=student(exam, "early"), started_at=timezone.now(), exam_status="in_progress",
    )
    with patch("apps.contests.tasks.deliver_submission_email.delay", side_effect=[OSError(), None]) as send:
        finalize_submission(attempt, submit_reason="Early")
        reconcile_integrity_once(exam.end_time - timedelta(seconds=1))
        send.assert_not_called()
        reconcile_integrity_once(exam.end_time)
        exam.refresh_from_db()
        assert exam.results_published
        reconcile_integrity_once(exam.end_time)
        reconcile_integrity_once(exam.end_time)
        assert send.call_count == 2


def test_manual_coding_and_paper_exams_are_never_auto_published(exam):
    exam.individual_duration_minutes = None
    for kind, manual in (("coding", True), ("paper_exam", False)):
        exam.contest_type, exam.manual_results = kind, manual
        exam.save()
        reconcile_integrity_once(exam.end_time)
        exam.refresh_from_db()
        assert not exam.results_published


def test_teacher_cannot_release_automatic_results_early_or_retract(exam):
    exam.individual_duration_minutes = None
    for current in (False, True):
        exam.results_published = current
        exam.save()
        serializer = ContestCreateUpdateSerializer(exam, data={"results_published": not current}, partial=True)
        assert not serializer.is_valid()
        assert "results_published" in serializer.errors


def _completed_attempt(exam, name):
    now = timezone.now()
    return ContestParticipant.objects.create(
        contest=exam, user=student(exam, name), exam_status="submitted", started_as_student=True,
        started_at=now - timedelta(minutes=10), left_at=now - timedelta(minutes=5),
        submit_reason="Time expired", violation_count=1, pending_report_hash="old",
    )


def test_retake_archives_one_student_and_starts_fresh_only_on_entry(exam):
    from apps.contests.models import ExamEvent

    exam.end_time = timezone.now() + timedelta(days=1)
    exam.individual_duration_minutes = 180
    exam.allow_multiple_joins = False
    exam.save()
    candidate = _completed_attempt(exam, "retaking")
    candidate.started_at -= timedelta(hours=3)
    candidate.save()
    other = _completed_attempt(exam, "unaffected")
    problem = CodingProblem.objects.create(slug="retake", created_by=exam.owner)
    bind_problem_to_contest(exam, problem)
    for p in (candidate, other):
        Submission.objects.create(
            contest=exam, user=p.user, problem=problem, language="python", code="print(1)", status="AC", score=100,
        )
        ExamEvent.objects.create(contest=exam, user=p.user, event_type="tab_hidden")

    client = APIClient()
    client.force_authenticate(exam.owner)
    root = f"/api/v1/contests/{exam.pk}/"
    url = root + "grant_retake/"
    actions = client.get(root + f"participants/{candidate.user_id}/dashboard/").data["actions"]
    assert not actions["can_reopen_exam"]
    token = str(candidate.integrity_attempt_id)
    assert actions["retake_attempt_id"] == token
    data = {"user_id": candidate.user_id, "attempt_id": token}
    assert client.post(url, {**data, "user_id": other.user_id}, format="json").status_code == 400
    assert client.post(url, data, format="json").status_code == 200
    assert client.post(url, data, format="json").status_code == 400
    old_start = candidate.started_at
    candidate.refresh_from_db()
    assert candidate.exam_status == "not_started"
    assert candidate.started_at is None and candidate.left_at is None and not candidate.pending_report_hash
    assert candidate.violation_count == 0 and str(candidate.integrity_attempt_id) != token
    history = candidate.retakes.get()
    assert history.started_at == old_start and history.granted_by == exam.owner
    assert Submission.all_records.get(archived_attempt_id=token).score == 100
    assert ExamEvent.all_records.get(archived_attempt_id=token).user_id == candidate.user_id
    assert Submission.objects.get(contest=exam).user_id == other.user_id
    assert ExamEvent.objects.get(contest=exam).user_id == other.user_id
    other.refresh_from_db()
    assert other.exam_status == "submitted" and other.violation_count == 1

    client.force_authenticate(candidate.user)
    assert str(client.get(root).data["retake_id"]) == token
    before = timezone.now()
    response = client.post(root + "exam/start/", {}, format="json", HTTP_X_DEVICE_ID="fresh")
    assert response.status_code == 200, response.data
    candidate.refresh_from_db()
    assert candidate.started_at >= before
    assert response.data["deadline_at"] == candidate.started_at + timedelta(minutes=180)


def test_retake_rechecks_role_state_and_last_start(exam):
    attempt = _completed_attempt(exam, "limited")
    client = APIClient()
    url = f"/api/v1/contests/{exam.pk}/grant_retake/"
    data = {"user_id": attempt.user_id, "attempt_id": str(attempt.integrity_attempt_id)}
    client.force_authenticate(attempt.user)
    assert client.post(url, data, format="json").status_code == 403
    client.force_authenticate(exam.owner)
    # The contest still runs but there is no longer enough time for a new clock.
    assert client.post(url, data, format="json").status_code == 400
    exam.end_time += timedelta(hours=1)
    exam.save()
    for state in ("in_progress", "paused", "locked", "not_started"):
        attempt.exam_status = state
        attempt.save()
        assert client.post(url, data, format="json").status_code == 400
    attempt.exam_status = "submitted"
    attempt.save()
    exam.individual_duration_minutes = None
    exam.save()
    assert client.post(url, data, format="json").status_code == 400
    assert not attempt.retakes.exists()


def test_retake_waits_for_judging_and_pending_monitoring_uploads(exam):
    from apps.contests.models import ExamIntegrityRun, IntegrityUploadGrant
    from apps.contests.services.participant_state import can_grant_retake, grant_coding_retake

    exam.end_time += timedelta(hours=2)
    exam.save()
    attempt = _completed_attempt(exam, "finishing")
    problem = CodingProblem.objects.create(slug="in-flight", created_by=exam.owner)
    bind_problem_to_contest(exam, problem)
    code = Submission.objects.create(
        contest=exam, user=attempt.user, problem=problem, language="python", code="print(1)", status="judging",
    )
    grant = dict(activity_user=exam.owner, expected_attempt=attempt.integrity_attempt_id)
    with pytest.raises(ValidationError):
        grant_coding_retake(attempt, **grant)
    code.status = "AC"
    code.save()
    upload = IntegrityUploadGrant.objects.create(
        run=ExamIntegrityRun.objects.create(contest=exam), participant=attempt,
        device_id="device", attempt_id=attempt.integrity_attempt_id,
        submitted_at=attempt.left_at, accept_until=timezone.now() + timedelta(minutes=1),
    )
    assert not can_grant_retake(exam, attempt)
    with pytest.raises(ValidationError):
        grant_coding_retake(attempt, **grant)
    assert not attempt.retakes.exists()
    upload.completed_at = timezone.now()
    upload.save()
    assert can_grant_retake(exam, attempt)
    grant_coding_retake(attempt, **grant)
    upload.refresh_from_db()
    assert upload.revoked_at is not None


def test_practice_retake_requires_opt_in_own_attempt_and_open_window(exam):
    from apps.contests.models import PracticeRetakePolicy

    exam.end_time = timezone.now() + timedelta(hours=1)
    exam.save()
    candidate = _completed_attempt(exam, "practice")
    other = _completed_attempt(exam, "other")
    client = APIClient()
    client.force_authenticate(candidate.user)
    root = f"/api/v1/contests/{exam.pk}/"
    url = root + "practice_retake/"
    token = str(candidate.integrity_attempt_id)
    body = {"attempt_id": token}
    assert client.get(root).data["practice_attempt_id"] is None
    assert client.post(url, body).status_code == 403
    PracticeRetakePolicy.objects.create(contest=exam)
    assert client.get(root).data["practice_attempt_id"] == token
    assert client.post(url, {"attempt_id": str(other.integrity_attempt_id)}).status_code == 400
    assert client.post(url, body).status_code == 200
    assert client.post(url, body).status_code == 400
    candidate.refresh_from_db()
    assert candidate.exam_status == "not_started" and candidate.started_at is None
    assert candidate.retakes.get().granted_by == candidate.user
    other.refresh_from_db()
    assert other.exam_status == "submitted"
    client.force_authenticate(other.user)
    exam.end_time = timezone.now() + timedelta(minutes=4)
    exam.save()
    assert client.get(root).data["practice_attempt_id"] is None
    assert client.post(url, {"attempt_id": str(other.integrity_attempt_id)}).status_code == 400


@pytest.mark.parametrize("published", [False, True])
def test_history_upgrade_preserves_standings_and_does_not_dispatch(exam, published):
    from importlib import import_module
    from django.apps import apps
    from django.db import connection
    from apps.contests.services.scoreboard import ScoreboardScope, ScoreboardService

    normalize = import_module("apps.contests.migrations.0021_normalize_history").normalize_history
    exam.individual_duration_minutes = None
    exam.end_time = timezone.now() - timedelta(minutes=1)
    exam.manual_results = True
    exam.results_published = published
    exam.cheat_detection_enabled = False
    exam.save()
    user = student(exam, "history")
    attempt = ContestParticipant.objects.create(
        contest=exam, user=user, started_at=exam.start_time,
        started_as_student=True, exam_status="in_progress",
    )
    problem = CodingProblem.objects.create(slug="history", created_by=exam.owner)
    binding = bind_problem_to_contest(exam, problem, score=20)
    submission = Submission.objects.create(
        contest=exam, problem=problem, user=user, language="cpp", code="int main() {}", status="AC", score=100,
    )

    def standings():
        rows = ScoreboardService.calculate(exam, ScoreboardScope(viewer=exam.owner, mode="export")).standings
        return [(row["rank"], row["total_score"], row["problems"]) for row in rows]

    before = standings()
    assert before and before[0][1] == 20
    with patch("apps.contests.tasks.deliver_submission_email.delay") as send:
        for _ in range(2):
            normalize(apps, SimpleNamespace(connection=connection))
        reconcile_integrity_once(timezone.now())
        send.assert_not_called()
    attempt.refresh_from_db()
    submission.refresh_from_db()
    exam.refresh_from_db()
    assert submission.contest_question_binding_id == binding.pk
    assert submission.score == 100 and submission.status == "AC"
    assert attempt.exam_status == "submitted" and attempt.left_at is None
    assert attempt.pending_report_hash is None
    assert not exam.automatic_results and exam.results_published == published
    assert exam.report_includes_grading and standings() == before
