from uuid import uuid4

from apps.contests.models import ContestParticipant, ExamExperienceFeedback, ExamStatus
from apps.contests.tests.participation.test_participation import ParticipationFixture


class ExamFeedbackTests(ParticipationFixture):
    def setUp(self):
        super().setUp()
        self.participant = ContestParticipant.objects.create(
            contest=self.contest, user=self.student, exam_status=ExamStatus.SUBMITTED
        )
        self.url = f"/api/v1/contests/{self.contest.pk}/exam/feedback/"
        self.client.force_authenticate(self.student)

    def test_optional_trimmed_comment_and_idempotent_retry(self):
        self.assertEqual(self.client.get(self.url).json(), {"submitted": False})
        for payload in [{"rating": 4, "comment": "  easy  "}, {"rating": 1}]:
            self.assertEqual(self.client.post(self.url, payload, format="json").json(), {"submitted": True})
        row = ExamExperienceFeedback.objects.get()
        self.assertEqual((row.rating, row.comment, row.participant_id), (4, "easy", self.participant.pk))
        self.assertEqual(self.client.get(self.url).json(), {"submitted": True})
        self.participant.integrity_attempt_id = uuid4()
        self.participant.save(update_fields=["integrity_attempt_id"])
        self.assertEqual(self.client.get(self.url).json(), {"submitted": False})
        self.assertEqual(self.client.post(self.url, {"rating": 5}, format="json").status_code, 200)
        self.assertEqual(ExamExperienceFeedback.objects.count(), 2)

    def test_requires_own_submitted_attempt(self):
        self.participant.exam_status = ExamStatus.IN_PROGRESS
        self.participant.save(update_fields=["exam_status"])
        for user, code in [(self.student, 403), (self.other_student, 404)]:
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, code)
            self.assertEqual(self.client.post(self.url, {"rating": 3}, format="json").status_code, code)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, (401, 403))
        self.assertFalse(ExamExperienceFeedback.objects.exists())

    def test_validates_rating_and_comment(self):
        for payload in [{}, {"rating": 0}, {"rating": 6}, {"rating": 2.5}, {"rating": 4, "comment": "x" * 1001}]:
            self.assertEqual(self.client.post(self.url, payload, format="json").status_code, 400)
        self.assertFalse(ExamExperienceFeedback.objects.exists())
