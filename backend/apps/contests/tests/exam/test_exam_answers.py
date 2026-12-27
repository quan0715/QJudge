from django.urls import reverse
from django.core.cache import cache
from rest_framework import status
from rest_framework.test import APITestCase
from django.contrib.auth import get_user_model
from django.utils import timezone
from datetime import timedelta
from uuid import uuid4
from apps.contests.models import (
    Contest, ContestParticipant, ExamQuestion, ExamAnswer,
    ExamStatus, ExamQuestionType, ExamQuestionScorePolicy,
)
from apps.contests.services.anti_cheat_session import active_session_key
from apps.contests.services.question_edit_lock import has_exam_attempts

User = get_user_model()


class ExamAnswerTestBase(APITestCase):
    """Shared setup for exam answer tests."""

    def setUp(self):
        cache.clear()
        self.student = User.objects.create_user(
            username='student', email='student@test.com', password='pass'
        )
        self.teacher = User.objects.create_user(
            username='teacher', email='teacher@test.com', password='pass',
            is_staff=True, role='admin'
        )
        self.contest = Contest.objects.create(
            name='Exam Test',
            start_time=timezone.now() - timedelta(minutes=10),
            end_time=timezone.now() + timedelta(hours=2),
            owner=self.teacher,
            contest_type='paper_exam',
            status='published',
            cheat_detection_enabled=True,
        )
        self.participant = ContestParticipant.objects.create(
            contest=self.contest,
            user=self.student,
            exam_status=ExamStatus.IN_PROGRESS,
            started_at=timezone.now(),
        )
        # Create questions
        self.q_single = ExamQuestion.objects.create(
            contest=self.contest,
            question_type=ExamQuestionType.SINGLE_CHOICE,
            prompt='Pick one',
            options=['A', 'B', 'C'],
            correct_answer=1,
            explanation='Single-choice explanation',
            score=5,
            order=1,
        )
        self.q_multi = ExamQuestion.objects.create(
            contest=self.contest,
            question_type=ExamQuestionType.MULTIPLE_CHOICE,
            prompt='Pick many',
            options=['X', 'Y', 'Z'],
            correct_answer=[0, 2],
            explanation='Multiple-choice explanation',
            score=10,
            order=2,
        )
        self.q_essay = ExamQuestion.objects.create(
            contest=self.contest,
            question_type=ExamQuestionType.ESSAY,
            prompt='Explain something',
            explanation='Essay explanation',
            score=20,
            order=3,
        )

    def _roster_total(self):
        """The student's total on the teacher's roster card."""
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.get(f'/api/v1/contests/{self.contest.id}/participants/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        row = next(r for r in resp.data if r['user_id'] == self.student.id)
        return row['total_score']


class ExamAnswerSubmitTests(ExamAnswerTestBase):
    """Tests for POST /exam-answers/submit/"""

    def _url(self):
        return reverse(
            'contests:contest-exam-answers-submit-answer',
            kwargs={'contest_pk': self.contest.id}
        )

    def test_submit_single_choice_correct(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 1},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        body = resp.json()
        self.assertEqual(set(body), {"data", "meta"})
        self.assertEqual(body["data"]["answer"], {"selected": 1})
        self.assertIsInstance(body["meta"], dict)
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_single)
        self.assertTrue(ans.is_correct)
        self.assertEqual(ans.score, 5)

    def test_submit_single_choice_wrong(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 0},
        }, format='json')
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_single)
        self.assertFalse(ans.is_correct)
        self.assertEqual(ans.score, 0)

    def test_submit_multiple_choice_correct(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_multi.id,
            'answer': {'selected': [0, 2]},
        }, format='json')
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_multi)
        self.assertTrue(ans.is_correct)
        self.assertEqual(ans.score, 10)

    def test_submit_essay(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_essay.id,
            'answer': {'text': 'My essay answer'},
        }, format='json')
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_essay)
        self.assertIsNone(ans.is_correct)
        self.assertIsNone(ans.score)

    def test_legacy_subjective_question_accepts_document_answer(self):
        self.client.force_authenticate(user=self.student)
        document = {'version': 1, 'nodes': [
            {'type': 'paragraph', 'children': [{'type': 'text', 'text': '第一段'}]},
            {'type': 'paragraph', 'children': []},
            {'type': 'paragraph', 'children': [
                {'type': 'text', 'text': '理由 '}, {'type': 'math', 'latex': r'\frac{1}{2}'},
            ]},
        ]}
        resp = self.client.post(self._url(), {
            'question_id': self.q_essay.id, 'answer': {'document': document},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_essay)
        self.assertEqual(ans.answer['document'], document)
        # Text consumers (PDF report, participant dashboard, grading tools) read this projection.
        self.assertEqual(ans.answer['text'], '第一段\n\n理由 ' + r'$\frac{1}{2}$')

    def test_document_validation_applies_to_legacy_subjective_questions(self):
        self.client.force_authenticate(user=self.student)
        for document in [
            {'version': 2, 'nodes': []},
            {'version': 1, 'nodes': [{'type': 'paragraph', 'children': [
                {'type': 'text', 'text': 'x' * (32 * 1024 + 1)},
            ]}]},
        ]:
            with self.subTest(document_version=document['version']):
                resp = self.client.post(self._url(), {
                    'question_id': self.q_essay.id, 'answer': {'document': document},
                }, format='json')
                self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(ExamAnswer.objects.filter(participant=self.participant, question=self.q_essay).exists())

    def test_submit_subjective_answer_rejects_text_over_32kb(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_essay.id,
            'answer': {'text': 'x' * (32 * 1024 + 1)},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(
            ExamAnswer.objects.filter(participant=self.participant, question=self.q_essay).exists()
        )

    def test_invalid_answer_uses_the_same_contract_as_grading(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.post(self._url(), {}, format="json")
        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertEqual(set(body), {"errors", "meta"})
        self.assertIn("timestamp", body["meta"])
        self.assertIn("question_id", {item["field"] for item in body["errors"]})

    def test_device_conflict_preserves_exam_context_and_does_not_save(self):
        self.client.force_authenticate(user=self.student)
        key = active_session_key(self.contest.pk, self.student.pk)
        cache.set(key, {"device_id": "first"}, timeout=60)
        self.addCleanup(cache.delete, key)
        response = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 1},
        }, format='json', HTTP_X_DEVICE_ID="second")
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        error = response.json()["errors"][0]
        self.assertEqual(error["code"], "exam_active_other_device")
        self.assertEqual(str(error["details"]["active_exam"]["contest_id"]), str(self.contest.pk))
        self.assertFalse(ExamAnswer.objects.filter(participant=self.participant).exists())

    def test_upsert_answer(self):
        """Submitting again updates the existing answer."""
        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 0},
        }, format='json')
        resp = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 1},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ExamAnswer.objects.filter(
            participant=self.participant, question=self.q_single
        ).count(), 1)
        ans = ExamAnswer.objects.get(participant=self.participant, question=self.q_single)
        self.assertEqual(ans.answer['selected'], 1)

    def test_auto_grade_uses_current_question_rules(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 1},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        answer = ExamAnswer.objects.get(
            participant=self.participant,
            question=self.q_single,
        )

        self.q_single.correct_answer = 0
        self.q_single.score = 7
        self.q_single.save(update_fields=['correct_answer', 'score'])
        answer.auto_grade()

        self.assertFalse(answer.is_correct)
        self.assertEqual(answer.score, 0)

    def test_roster_total_follows_auto_grade(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 1},
        }, format='json')
        self.assertEqual(self._roster_total(), 5.0)

        self.client.force_authenticate(user=self.student)
        self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 0},
        }, format='json')
        self.assertEqual(self._roster_total(), 0.0)

    def test_submit_requires_in_progress(self):
        """Cannot submit when exam is not in progress."""
        self.participant.exam_status = ExamStatus.SUBMITTED
        self.participant.save()
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 0},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_submit_nonexistent_question(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': str(uuid4()),
            'answer': {'selected': 0},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_submit_unauthenticated(self):
        resp = self.client.post(self._url(), {
            'question_id': self.q_single.id,
            'answer': {'selected': 0},
        }, format='json')
        self.assertIn(resp.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN])

    def test_answer_records_an_attempt(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_essay.id,
            'answer': {'text': 'hello'},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(has_exam_attempts(self.contest))

    def test_empty_answer_records_an_attempt(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(self._url(), {
            'question_id': self.q_essay.id,
            'answer': {'text': ''},
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(has_exam_attempts(self.contest))


class ExamAnswerMyAnswersTests(ExamAnswerTestBase):
    """Tests for GET /exam-answers/my-answers/"""

    def _url(self):
        return reverse(
            'contests:contest-exam-answers-my-answers',
            kwargs={'contest_pk': self.contest.id}
        )

    def test_get_my_answers(self):
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]['question_id'], str(self.q_single.id))

    def test_empty_answers(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 0)

    def test_my_answers_readable_after_contest_ends(self):
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'kept after the exam'},
        )
        self.participant.exam_status = ExamStatus.SUBMITTED
        self.participant.save(update_fields=['exam_status'])
        self.contest.end_time = timezone.now() - timedelta(minutes=1)
        self.contest.save(update_fields=['end_time'])

        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data[0]['answer'], {'text': 'kept after the exam'})


class ExamAnswerResultsTests(ExamAnswerTestBase):
    """Tests for GET /exam-answers/results/"""

    def _url(self):
        return reverse(
            'contests:contest-exam-answers-results',
            kwargs={'contest_pk': self.contest.id}
        )

    def test_results_blocked_before_publish(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_results_available_after_publish(self):
        self.contest.results_published = True
        self.contest.save()
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            is_correct=True,
            score=5,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        rows = resp.data['data']
        self.assertEqual(len(rows), 1)
        self.assertEqual(float(rows[0]['score']), 5.0)
        # Students get their answer and grading, never the teacher's explanation.
        self.assertNotIn('question_explanation', rows[0])

    def test_results_apply_score_policies_like_the_pdf_report(self):
        self.q_multi.score_policy = ExamQuestionScorePolicy.REDISTRIBUTE
        self.q_multi.score_policy_config = {'redistribute_to': [str(self.q_single.id)]}
        self.q_multi.save(update_fields=['score_policy', 'score_policy_config'])
        self.q_essay.score_policy = ExamQuestionScorePolicy.FULL_MARKS
        self.q_essay.save(update_fields=['score_policy'])
        self.contest.results_published = True
        self.contest.save(update_fields=['results_published'])
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            is_correct=True,
            score=5,
        )

        self.client.force_authenticate(user=self.student)
        resp = self.client.get(self._url())

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        row = resp.data['data'][0]
        self.assertEqual(float(row['score']), 5.0)
        self.assertEqual(row['effective_score'], 15.0)
        self.assertEqual(row['effective_max_score'], 15.0)
        # 15 from the redistributed single choice + 20 from the unanswered
        # full-marks essay; identical to the PDF report's breakdown.
        self.assertEqual(resp.data['meta']['total_score'], 35.0)
        self.assertEqual(resp.data['meta']['max_total_score'], 35.0)

    def test_teacher_can_view_before_publish(self):
        self.client.force_authenticate(user=self.teacher)
        # Teacher needs to be a participant to use the results endpoint
        ContestParticipant.objects.create(
            contest=self.contest, user=self.teacher,
            exam_status=ExamStatus.NOT_STARTED,
        )
        resp = self.client.get(self._url())
        self.assertEqual(resp.status_code, status.HTTP_200_OK)


class ExamAnswerGradeTests(ExamAnswerTestBase):
    """Tests for POST /exam-answers/{id}/grade/ and GET /exam-answers/all-answers/"""

    def test_teacher_grade_answer(self):
        ans = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': ans.id}
        )
        resp = self.client.post(url, {
            'score': 15,
            'feedback': 'Good answer',
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ans.refresh_from_db()
        self.assertEqual(ans.score, 15)
        self.assertEqual(ans.feedback, 'Good answer')
        self.assertEqual(ans.graded_by, self.teacher)
        self.assertEqual(self._roster_total(), 15.0)

    def test_teacher_grade_answer_rounds_roster_total(self):
        ans = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': ans.id}
        )
        resp = self.client.post(url, {
            'score': 1.6,
            'feedback': 'Partial credit',
        }, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(self._roster_total(), 1.6)

    def test_teacher_grade_after_exam_submitted(self):
        """考生已交卷仍可批改問答題（配合前端 E2E 交卷後批改流程）。"""
        self.participant.exam_status = ExamStatus.SUBMITTED
        self.participant.save(update_fields=["exam_status"])
        ans = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={"text": "Submitted essay"},
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            "contests:contest-exam-answers-grade-answer",
            kwargs={"contest_pk": self.contest.id, "pk": ans.id},
        )
        resp = self.client.post(
            url, {"score": 12, "feedback": "ok"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ans.refresh_from_db()
        self.assertEqual(ans.score, 12)
        self.assertEqual(self._roster_total(), 12.0)

    def test_student_cannot_grade(self):
        ans = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
        )
        self.client.force_authenticate(user=self.student)
        url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': ans.id}
        )
        resp = self.client.post(url, {'score': 15}, format='json')
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def _batch_grade_url(self):
        return reverse(
            'contests:contest-exam-answers-batch-grade',
            kwargs={'contest_pk': self.contest.id},
        )

    def test_only_if_ungraded_skips_graded_answer(self):
        graded = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            score=5,
        )
        ungraded = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
        )
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.post(self._batch_grade_url(), {
            'grades': [
                {'exam_answer_id': graded.id, 'score': 9, 'feedback': 'AI'},
                {'exam_answer_id': ungraded.id, 'score': 12, 'feedback': 'AI'},
            ],
            'only_if_ungraded': True,
        }, format='json')

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [r['status'] for r in resp.data['results']], ['skipped', 'ok'],
        )
        self.assertEqual(resp.data['graded_count'], 1)
        graded.refresh_from_db()
        ungraded.refresh_from_db()
        self.assertEqual(graded.score, 5)
        self.assertEqual(ungraded.score, 12)
        self.assertEqual(ungraded.graded_by, self.teacher)

    def test_question_id_limits_batch_grade_to_that_question(self):
        other = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
        )
        target = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
        )
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.post(self._batch_grade_url(), {
            'grades': [
                {'exam_answer_id': other.id, 'score': 3, 'feedback': 'AI'},
                {'exam_answer_id': target.id, 'score': 9, 'feedback': 'AI'},
            ],
            'only_if_ungraded': True,
            'question_id': self.q_essay.id,
        }, format='json')

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r['status'] for r in resp.data['results']], ['error', 'ok'])
        other.refresh_from_db()
        self.assertIsNone(other.score)

    def test_batch_grade_without_flag_still_overwrites(self):
        graded = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
            score=5,
        )
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.post(self._batch_grade_url(), {
            'grades': [{'exam_answer_id': graded.id, 'score': 9, 'feedback': 'x'}],
        }, format='json')

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        graded.refresh_from_db()
        self.assertEqual(graded.score, 9)

    def test_scores_above_the_question_maximum_are_rejected(self):
        answer = ExamAnswer.objects.create(
            participant=self.participant, question=self.q_essay, answer={'text': 'x'}, score=5,
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': answer.id},
        )

        single = self.client.post(url, {'score': 20.5}, format='json')
        batch = self.client.post(self._batch_grade_url(), {
            'grades': [{'exam_answer_id': answer.id, 'score': 200}, 'not an object'],
        }, format='json')

        self.assertEqual(single.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual([r['status'] for r in batch.data['results']], ['error', 'error'])
        answer.refresh_from_db()
        self.assertEqual(answer.score, 5)

    def test_omitted_feedback_is_kept_and_empty_feedback_clears_it(self):
        answer = ExamAnswer.objects.create(
            participant=self.participant, question=self.q_essay, answer={'text': 'x'},
            score=5, feedback='Written by the teacher',
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': answer.id},
        )

        self.client.post(url, {'score': 6}, format='json')
        self.client.post(
            self._batch_grade_url(), {'grades': [{'exam_answer_id': answer.id, 'score': 20}]}, format='json',
        )
        answer.refresh_from_db()
        self.assertEqual((answer.score, answer.feedback), (20, 'Written by the teacher'))

        self.client.post(url, {'score': 6, 'feedback': ''}, format='json')
        answer.refresh_from_db()
        self.assertEqual(answer.feedback, '')

    def _ungrade(self, answer, payload=None):
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-ungrade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': answer.id},
        )
        return self.client.post(url, payload or {}, format='json')

    def _graded_essay(self, score=8, feedback='AI'):
        return ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'My essay'},
            score=score,
            feedback=feedback,
            graded_by=self.teacher,
        )

    def test_ungrade_without_expectation_clears_grade(self):
        ans = self._graded_essay()

        resp = self._ungrade(ans)

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ans.refresh_from_db()
        self.assertIsNone(ans.score)
        self.assertEqual(ans.feedback, '')
        self.assertIsNone(ans.graded_by)

    def test_ungrade_clears_grade_that_still_matches_expectation(self):
        ans = self._graded_essay(score=8, feedback='AI')

        resp = self._ungrade(ans, {'expected_score': 8.0, 'expected_feedback': 'AI'})

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ans.refresh_from_db()
        self.assertIsNone(ans.score)

    def test_ungrade_keeps_grade_changed_since_expectation(self):
        # Another teacher saved 6 / "TA" after the AI wrote 8 / "AI".
        ans = self._graded_essay(score=6, feedback='TA')

        resp = self._ungrade(ans, {'expected_score': 8, 'expected_feedback': 'AI'})

        self.assertEqual(resp.status_code, status.HTTP_409_CONFLICT)
        ans.refresh_from_db()
        self.assertEqual(ans.score, 6)
        self.assertEqual(ans.feedback, 'TA')
        self.assertEqual(ans.graded_by, self.teacher)

    def test_ungrade_keeps_grade_when_only_feedback_changed(self):
        ans = self._graded_essay(score=8, feedback='TA 補充')

        resp = self._ungrade(ans, {'expected_score': 8, 'expected_feedback': 'AI'})

        self.assertEqual(resp.status_code, status.HTTP_409_CONFLICT)
        ans.refresh_from_db()
        self.assertEqual(ans.feedback, 'TA 補充')

    def test_ungrade_rejects_non_numeric_expected_score(self):
        ans = self._graded_essay()

        resp = self._ungrade(ans, {'expected_score': 'abc'})

        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        ans.refresh_from_db()
        self.assertEqual(ans.score, 8)

    def test_teacher_view_all_answers(self):
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
        )
        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-all-answers',
            kwargs={'contest_pk': self.contest.id}
        )
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data), 1)

    def test_student_cannot_view_all(self):
        self.client.force_authenticate(user=self.student)
        url = reverse(
            'contests:contest-exam-answers-all-answers',
            kwargs={'contest_pk': self.contest.id}
        )
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_view_dashboard_summary(self):
        second_student = User.objects.create_user(
            username='student2',
            email='student2@test.com',
            password='pass',
            role='student',
        )
        second_participant = ContestParticipant.objects.create(
            contest=self.contest,
            user=second_student,
            exam_status=ExamStatus.SUBMITTED,
            started_at=timezone.now(),
        )
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            is_correct=True,
            score=5,
        )
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'draft'},
            score=None,
        )
        ExamAnswer.objects.create(
            participant=second_participant,
            question=self.q_single,
            answer={'selected': 0},
            is_correct=False,
            score=0,
        )
        ExamAnswer.objects.create(
            participant=second_participant,
            question=self.q_essay,
            answer={'text': 'graded'},
            score=18,
            graded_at=timezone.now(),
        )

        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-dashboard-summary',
            kwargs={'contest_pk': self.contest.id},
        )
        resp = self.client.get(url)

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['contest']['participant_count'], 2)
        self.assertEqual(resp.data['contest']['completed_count'], 1)
        self.assertEqual(resp.data['summary']['max_total_score'], 35)
        self.assertEqual(len(resp.data['questions']), 3)

        single_summary = next(item for item in resp.data['questions'] if item['question_id'] == str(self.q_single.id))
        essay_summary = next(item for item in resp.data['questions'] if item['question_id'] == str(self.q_essay.id))

        self.assertEqual(single_summary['objective_stats']['correct_rate'], 50)
        self.assertEqual(single_summary['answer_count'], 2)
        self.assertEqual(essay_summary['subjective_stats']['graded_count'], 1)
        self.assertEqual(essay_summary['subjective_stats']['pending_count'], 1)

    def test_participant_can_view_dashboard_summary_after_results_published(self):
        self.contest.results_published = True
        self.contest.save(update_fields=['results_published'])
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            is_correct=True,
            score=5,
        )

        self.client.force_authenticate(user=self.student)
        url = reverse(
            'contests:contest-exam-answers-dashboard-summary',
            kwargs={'contest_pk': self.contest.id},
        )
        resp = self.client.get(url)

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['contest']['participant_count'], 1)
        self.assertEqual(resp.data['score_distribution'][-1]['range_label'], '90-100%')
        # Students get the class standing and each question's class average, nothing finer.
        single = next(item for item in resp.data['questions'] if item['question_id'] == str(self.q_single.id))
        self.assertEqual(single['score_rate'], 100)
        self.assertEqual(
            set(single),
            {'question_id', 'question_label', 'order', 'max_score', 'average_score', 'score_rate'},
        )

    def test_participant_cannot_view_dashboard_summary_before_results_published(self):
        self.client.force_authenticate(user=self.student)
        url = reverse(
            'contests:contest-exam-answers-dashboard-summary',
            kwargs={'contest_pk': self.contest.id},
        )
        resp = self.client.get(url)

        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_dashboard_summary_cache_invalidates_on_submission(self):
        self.client.force_authenticate(user=self.teacher)
        summary_url = reverse(
            'contests:contest-exam-answers-dashboard-summary',
            kwargs={'contest_pk': self.contest.id},
        )

        first = self.client.get(summary_url)
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        initial_single = next(
            item for item in first.data['questions']
            if item['question_id'] == str(self.q_single.id)
        )
        self.assertEqual(initial_single['answer_count'], 0)

        self.client.force_authenticate(user=self.student)
        submit_url = reverse(
            'contests:contest-exam-answers-submit-answer',
            kwargs={'contest_pk': self.contest.id},
        )
        submit = self.client.post(
            submit_url,
            {
                'question_id': self.q_single.id,
                'answer': {'selected': 1},
            },
            format='json',
        )
        self.assertEqual(submit.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.teacher)
        second = self.client.get(summary_url)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        updated_single = next(
            item for item in second.data['questions']
            if item['question_id'] == str(self.q_single.id)
        )
        self.assertEqual(updated_single['answer_count'], 1)
        self.assertEqual(updated_single['objective_stats']['correct_rate'], 100)

    def test_teacher_view_question_detail(self):
        second_student = User.objects.create_user(
            username='student3',
            email='student3@test.com',
            password='pass',
            role='student',
        )
        second_participant = ContestParticipant.objects.create(
            contest=self.contest,
            user=second_student,
            exam_status=ExamStatus.SUBMITTED,
            started_at=timezone.now(),
        )
        ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_single,
            answer={'selected': 1},
            is_correct=True,
            score=5,
        )
        ExamAnswer.objects.create(
            participant=second_participant,
            question=self.q_single,
            answer={'selected': 0},
            is_correct=False,
            score=0,
        )

        self.client.force_authenticate(user=self.teacher)
        url = reverse(
            'contests:contest-exam-answers-question-detail',
            kwargs={'contest_pk': self.contest.id},
        )
        resp = self.client.get(url, {'question_id': str(self.q_single.id)})

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['kind'], ExamQuestionType.SINGLE_CHOICE)
        self.assertEqual(resp.data['omitted_count'], 0)
        self.assertEqual(
            resp.data['score_bands'],
            [
                {'label': '0', 'count': 1},
                {'label': '5', 'count': 1},
            ],
        )
        option_b = next(item for item in resp.data['option_distribution'] if item['label'].startswith('B.'))
        self.assertEqual(option_b['count'], 1)
        self.assertTrue(option_b['is_correct'])
        self.assertEqual(resp.data['omitted_participants'], [])

    def test_question_detail_cache_invalidates_on_grading(self):
        answer = ExamAnswer.objects.create(
            participant=self.participant,
            question=self.q_essay,
            answer={'text': 'draft'},
            score=None,
            graded_at=None,
        )

        self.client.force_authenticate(user=self.teacher)
        detail_url = reverse(
            'contests:contest-exam-answers-question-detail',
            kwargs={'contest_pk': self.contest.id},
        )
        first = self.client.get(detail_url, {'question_id': str(self.q_essay.id)})
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data['grading_progress']['graded'], 0)

        grade_url = reverse(
            'contests:contest-exam-answers-grade-answer',
            kwargs={'contest_pk': self.contest.id, 'pk': answer.id},
        )
        with self.captureOnCommitCallbacks(execute=True):
            grade = self.client.post(
                grade_url,
                {'score': 18, 'feedback': 'ok'},
                format='json',
            )
        self.assertEqual(grade.status_code, status.HTTP_200_OK)

        second = self.client.get(detail_url, {'question_id': str(self.q_essay.id)})
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data['grading_progress']['graded'], 1)
