from io import StringIO
from unittest.mock import patch

from apps.classrooms.models import ClassroomMember
from apps.classrooms.services.gradebook import build_classroom_gradebook, gradebook_to_payload, write_gradebook_csv
from apps.contests.models import Contest, ContestParticipant, ExamSeatPlan
from apps.contests.services.attendance import create_attendance_credential
from apps.contests.services.participation import is_contest_candidate, roster_user_ids
from apps.contests.tests.participation.test_participation import ParticipationFixture
from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy


class ExamAudienceTests(ParticipationFixture):
    def setUp(self):
        super().setUp()
        self.url = f"/api/v1/contests/{self.contest.pk}/"
        self.room = f"/api/v1/classrooms/{self.classroom.uuid}/"
        self.contest.status = "draft"
        self.contest.save()
        self.client.force_authenticate(self.owner)

    def update(self, expected=200, **data):
        response = self.client.patch(self.url, data, format="json")
        self.assertEqual(response.status_code, expected, response.content)
        self.contest.refresh_from_db()

    def test_default_and_explicit_return_to_whole_class_are_dynamic(self):
        self.assertFalse(self.contest.restrict_students)
        self.update(assigned_student_ids=[self.student.pk])
        self.assertEqual(self.client.get(self.url).data["assigned_student_ids"], [self.student.pk])
        self.update(name="Makeup")
        self.assertEqual(roster_user_ids(self.contest), [self.student.pk])
        self.update(assigned_student_ids=None)
        self.assertFalse(self.contest.assigned_students.exists())
        ClassroomMember.objects.create(classroom=self.classroom, user=self.outsider, role="student")
        self.assertTrue(is_contest_candidate(self.outsider, self.contest))
        self.assertEqual(len(roster_user_ids(self.contest)), 3)

    def test_only_managers_can_select_current_distinct_classroom_students(self):
        self.client.force_authenticate(self.ta)
        options = self.client.get(self.url + "audience-options/")
        self.assertEqual({row["id"] for row in options.data}, {self.student.pk, self.other_student.pk})
        for invalid in ([self.ta.pk], [self.outsider.pk], [self.platform_admin.pk], [self.student.pk] * 2):
            self.update(400, assigned_student_ids=invalid)
        self.update(assigned_student_ids=[self.student.pk], status="published")
        self.update(400, assigned_student_ids=None)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(self.url + "audience-options/").status_code, 403)
        self.assertIsNone(self.client.get(self.url).data.get("assigned_student_ids"))
        self.update(403, status="draft")
        self.assertTrue(self.contest.restrict_students)

    def test_empty_and_stale_selections_never_publish_to_everyone(self):
        self.update(assigned_student_ids=[])
        self.assertEqual(roster_user_ids(self.contest), [])
        self.update(400, status="published")
        self.assertEqual(self.client.post(self.url + "toggle_status/").status_code, 400)
        self.update(assigned_student_ids=[self.student.pk])
        self.classroom.memberships.filter(user=self.student).delete()
        self.update(400, status="published")
        self.assertFalse(is_contest_candidate(self.student, self.contest))
        self.assertEqual(self.contest.status, "draft")

    def test_publication_and_results_notify_only_selected_students_and_staff(self):
        # Manual results notices apply to paper exams. Coding sends individual reports.
        self.contest.contest_type = "paper_exam"
        self.contest.save(update_fields=["contest_type"])
        with patch("apps.contests.services.email_notifications.queue_emails") as emails:
            self.update(assigned_student_ids=[self.student.pk], status="published")
            self.update(results_published=True)
        self.assertEqual(emails.call_count, 2)
        for call in emails.call_args_list:
            recipients = call.args[0]
            self.assertIn(self.student.pk, recipients)
            self.assertIn(self.ta.pk, recipients)
            self.assertNotIn(self.other_student.pk, recipients)

    def test_assignment_filters_classroom_and_direct_entry(self):
        self.update(assigned_student_ids=[self.student.pk], status="published", attendance_check_enabled=True)
        self.assertFalse(ContestParticipant.objects.filter(contest=self.contest).exists())
        for manager in (self.owner, self.ta, self.platform_admin):
            self.assertTrue(is_contest_candidate(manager, self.contest))
        self.assertEqual(self.client.get(self.room).json()["data"]["contests"][0]["participant_count"], 1)
        self.assertEqual([row["user_id"] for row in self.client.get(self.url + "participants/").data],
                         [self.student.pk])
        self.client.force_authenticate(self.other_student)
        self.assertFalse(Contest.objects.visible_to(user=self.other_student).filter(pk=self.contest.pk).exists())
        self.assertEqual(self.client.get(self.room).json()["data"]["contests"], [])
        for suffix in ("contests/", "my-results/"):
            self.assertEqual(self.client.get(self.room + suffix).json()["data"], [])
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.url + "exam/start/").status_code, 403)
        token = create_attendance_credential(self.contest, "check_in")["token"]
        data = {"purpose": "check_in", "token": token, "mode": "student_self_scan"}
        for suffix in ("validate/", "events/"):
            self.assertEqual(self.client.post(self.url + "attendance/" + suffix, data, format="json").status_code, 403)
        self.client.force_authenticate(self.owner)
        assisted = {"purpose": "check_in", "mode": "teacher_assisted",
                    "user_id": self.other_student.pk, "reason": "In person"}
        self.assertEqual(self.client.post(self.url + "attendance/events/", assisted, format="json").status_code, 400)
        self.assertFalse(self.contest.registrations.exists())
        self.client.force_authenticate(self.student)
        self.assertEqual(len(self.client.get(self.room + "my-results/").json()["data"]), 1)
        self.assertEqual(self.client.post(self.url + "attendance/events/", data, format="json").status_code, 201)

    def test_paper_gradebook_and_preassigned_seats(self):
        a, b = str(self.student.pk), str(self.other_student.pk)
        plan = ExamSeatPlan.objects.create(contest=self.contest, grid=[[a, None, b, False, 0]], version=1)
        self.update(contest_type="paper_exam", assigned_student_ids=[self.student.pk])
        plan.refresh_from_db()
        self.assertEqual(plan.version, 1)
        self.update(status="published")
        plan.refresh_from_db()
        self.assertEqual(plan.grid, [[a, None, "", False, 0]])
        self.assertEqual(plan.version, 2)
        book = build_classroom_gradebook(self.classroom, viewer=self.owner)
        self.assertEqual(gradebook_to_payload(book)["contests"][0]["assigned_student_ids"], [self.student.pk])
        csv = StringIO()
        write_gradebook_csv(book, csv)
        self.assertIn("未指派", next(line for line in csv.getvalue().splitlines() if line.startswith("other_student,")))
        self.assertIsNone(next(s for s in book.students if s.user_id == self.student.pk).scores[self.contest.pk])

    def test_rejects_publishing_a_different_audience_than_reviewed(self):
        self.update(assigned_student_ids=[self.student.pk])
        self.update(409, expected_assigned_student_ids=None, status="published")
        self.update(409, expected_assigned_student_ids=[self.other_student.pk], status="published")
        self.update(expected_assigned_student_ids=[self.student.pk], status="published")

    def test_creation_validates_members_and_retains_selected_students(self):
        payload = {"name": "Makeup", "contest_type": "coding", "assigned_student_ids": [self.outsider.pk]}
        self.assertEqual(self.client.post(self.room + "contests/", payload, format="json").status_code, 400)
        self.assertFalse(Contest.objects.filter(name="Makeup").exists())
        payload["assigned_student_ids"] = [self.student.pk]
        self.assertEqual(self.client.post(self.room + "contests/", payload, format="json").status_code, 201)
        created = Contest.objects.get(name="Makeup")
        self.assertEqual(roster_user_ids(created), [self.student.pk])
        self.assertFalse(created.registrations.exists())

    def test_prior_check_in_prevents_reassignment_but_staff_trials_do_not(self):
        ContestParticipant.objects.create(contest=self.contest, user=self.owner)
        self.update(assigned_student_ids=[self.student.pk])
        ContestParticipant.objects.create(contest=self.contest, user=self.student)
        self.update(400, assigned_student_ids=[self.other_student.pk])
        self.assertEqual(roster_user_ids(self.contest), [self.student.pk])

    def test_assigned_student_can_start_flexible_exam_but_old_attempt_does_not_grant_access(self):
        self.update(assigned_student_ids=[self.student.pk], status="published", individual_duration_minutes=30)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.post(self.url + "exam/start/").status_code, 200)
        self.assertFalse(SubmissionAccessPolicy.enforce_contest_submission(self.student, self.contest))
        self.classroom.memberships.filter(user=self.student).delete()
        self.assertEqual(self.client.post(self.url + "exam/start/").status_code, 403)
        with self.assertRaises(SubmissionAccessError):
            SubmissionAccessPolicy.enforce_contest_submission(self.student, self.contest)
        for suffix in ("exam/runtime-state/", "exam/live/config/"):
            self.assertEqual(self.client.get(self.url + suffix).status_code, 403, suffix)
        self.assertIn(self.student.pk, roster_user_ids(self.contest))

    def test_unassigned_student_cannot_use_old_attempt_to_read_paper_or_submit(self):
        self.update(assigned_student_ids=[self.student.pk], status="published", contest_type="paper_exam")
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.post(self.url + "exam/start/").status_code, 200)
        self.assertEqual(self.client.get(self.url + "exam-paper/").status_code, 200)
        self.classroom.memberships.filter(user=self.student).delete()
        for suffix in ("exam-paper/", "exam-questions/", "exam-answers/my-answers/"):
            self.assertEqual(self.client.get(self.url + suffix).status_code, 403, suffix)
        self.assertEqual(self.client.post(self.url + "exam-answers/submit/", {}, format="json").status_code, 403)

    def test_locked_draft_can_only_remove_unused_stale_students(self):
        self.update(assigned_student_ids=[self.student.pk, self.other_student.pk])
        checkin = ContestParticipant.objects.create(contest=self.contest, user=self.student)
        self.classroom.memberships.filter(user=self.other_student).delete()
        ClassroomMember.objects.create(classroom=self.classroom, user=self.outsider, role="student")
        permissions = self.client.get(self.url).data["permissions"]
        self.assertFalse(permissions["can_edit_audience"])
        self.assertTrue(permissions["can_prune_audience"])
        for ids in (None, [], [self.outsider.pk], [self.student.pk, self.outsider.pk]):
            self.update(400, assigned_student_ids=ids)
        self.update(400, status="published")
        self.update(assigned_student_ids=[self.student.pk])
        self.update(expected_assigned_student_ids=[self.student.pk], status="published")
        self.assertTrue(self.contest.restrict_students)
        self.assertEqual(roster_user_ids(self.contest), [self.student.pk])
        self.assertTrue(self.contest.registrations.filter(pk=checkin.pk).exists())
        self.assertFalse(self.client.get(self.url).data["permissions"]["can_prune_audience"])

    def test_pruning_rechecks_membership_and_protects_attempts(self):
        self.update(assigned_student_ids=[self.student.pk, self.other_student.pk])
        ContestParticipant.objects.create(contest=self.contest, user=self.student)
        # A stale tab cannot remove a student who has since rejoined.
        self.update(400, assigned_student_ids=[self.student.pk])
        self.classroom.memberships.filter(user=self.other_student).delete()
        ContestParticipant.objects.create(contest=self.contest, user=self.other_student, exam_status="submitted")
        self.assertFalse(self.client.get(self.url).data["permissions"]["can_prune_audience"])
        self.update(400, assigned_student_ids=[self.student.pk])
        self.assertEqual(self.contest.assigned_students.count(), 2)
