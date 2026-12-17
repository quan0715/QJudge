from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamAnswer,
    ExamQuestion,
    ExamQuestionScorePolicy,
    ExamQuestionType,
    ExamStatus,
)
from apps.contests.tests import bind_problem_to_contest
from apps.problems.models import CodingProblem
from apps.submissions.models import Submission

User = get_user_model()


class ClassroomMyResultsApiTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username='mr_owner', email='mr_owner@test.com', password='pw', role='teacher'
        )
        self.student = User.objects.create_user(
            username='mr_student', email='mr_student@test.com', password='pw'
        )
        self.other = User.objects.create_user(
            username='mr_other', email='mr_other@test.com', password='pw'
        )
        self.outsider = User.objects.create_user(
            username='mr_out', email='mr_out@test.com', password='pw'
        )
        self.classroom = Classroom.objects.create(
            name='My results', owner=self.owner, invite_code='MYRES001'
        )
        for user in (self.student, self.other):
            ClassroomMember.objects.create(classroom=self.classroom, user=user, role='student')

        self.now = timezone.now()
        self.paper = self._contest('Quiz', 'paper_exam', results_published=True)
        self.question = ExamQuestion.objects.create(
            contest=self.paper,
            question_type=ExamQuestionType.SHORT_ANSWER,
            prompt='Q1',
            correct_answer='x',
            score=10,
            score_policy=ExamQuestionScorePolicy.NORMAL,
            order=0,
        )
        self.url = reverse('classrooms:classroom-my-results', kwargs={'id': self.classroom.uuid})

    def _contest(self, name, contest_type, *, status='published', results_published=False):
        contest = Contest.objects.create(
            name=name,
            contest_type=contest_type,
            status=status,
            results_published=results_published,
            start_time=self.now - timedelta(days=2),
            end_time=self.now - timedelta(days=1),
            owner=self.owner,
        )
        ClassroomContest.objects.create(classroom=self.classroom, contest=contest)
        return contest

    def _sit(self, user, score, exam_status=ExamStatus.SUBMITTED):
        participant = ContestParticipant.objects.create(
            contest=self.paper, user=user, exam_status=exam_status, started_at=self.now
        )
        ExamAnswer.objects.create(
            participant=participant, question=self.question, answer={'text': 'x'}, score=score
        )

    def _results(self, user):
        self.client.force_authenticate(user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.content)
        return {row['contest_id']: row for row in response.json()['data']}

    def test_student_gets_own_score_for_published_results(self):
        self._sit(self.student, 7)
        row = self._results(self.student)[str(self.paper.id)]
        self.assertEqual(row['score'], 7.0)
        self.assertEqual(row['max_score'], 10.0)

    def test_zero_score_is_not_null(self):
        self._sit(self.student, 0)
        self.assertEqual(self._results(self.student)[str(self.paper.id)]['score'], 0.0)

    def test_absent_student_gets_null_score(self):
        self._sit(self.other, 9)
        row = self._results(self.student)[str(self.paper.id)]
        self.assertIsNone(row['score'])
        self.assertEqual(row['max_score'], 10.0)
        self.assertIs(row['submitted'], False)

    def test_unpublished_results_hide_scores(self):
        self.paper.results_published = False
        self.paper.save(update_fields=['results_published'])
        self._sit(self.student, 7)
        row = self._results(self.student)[str(self.paper.id)]
        self.assertIsNone(row['score'])
        self.assertIsNone(row['max_score'])

    def test_submitted_flag(self):
        self._sit(self.student, 7)
        self._sit(self.other, 7, exam_status=ExamStatus.IN_PROGRESS)
        self.assertIs(self._results(self.student)[str(self.paper.id)]['submitted'], True)
        self.assertIs(self._results(self.other)[str(self.paper.id)]['submitted'], False)

    def test_draft_contests_excluded(self):
        draft = self._contest('Draft', 'paper_exam', status='draft')
        results = self._results(self.student)
        self.assertNotIn(str(draft.id), results)
        self.assertIn(str(self.paper.id), results)

    def _coding_submission(self, contest):
        problem = CodingProblem.objects.create(slug="my-score", created_by=self.owner)
        bind_problem_to_contest(contest, problem, score=100)
        for user, points in ((self.other, 88), (self.student, 55)):
            ContestParticipant.objects.create(
                contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS, started_at=self.now,
            )
            Submission.objects.create(contest=contest, user=user, problem=problem, score=points,
                                      status="WA", language="python", code="print(1)")
        return problem

    def test_fixed_exam_polls_only_for_participants_until_release(self):
        coding = self._contest("Final", "coding")
        cid = str(coding.id)
        self.assertFalse(self._results(self.student)[cid]["judging"])
        self._coding_submission(coding)
        collecting = self._results(self.student)[cid]
        self.assertTrue(collecting["judging"])
        self.assertFalse(collecting["submitted"])
        self.assertIsNone(collecting["score"])
        ContestParticipant.objects.filter(contest=coding).update(exam_status=ExamStatus.SUBMITTED)
        self.assertTrue(self._results(self.student)[cid]["judging"])
        coding.results_published = True
        coding.save(update_fields=["results_published"])
        result = self._results(self.student)[cid]
        self.assertFalse(result["judging"])
        self.assertEqual(result["score"], 55)

    def test_individual_coding_shows_score_only_after_own_submission(self):
        coding = self._contest("Review", "coding")
        coding.individual_duration_minutes = 60
        coding.save()
        problem = self._coding_submission(coding)
        self.assertIsNone(self._results(self.student)[str(coding.id)]["score"])
        ContestParticipant.objects.filter(contest=coding, user=self.student).update(exam_status=ExamStatus.SUBMITTED)
        pending = Submission.objects.create(contest=coding, user=self.student, problem=problem,
                                            status="judging", language="python", code="print(2)")
        self.assertTrue(self._results(self.student)[str(coding.id)]["judging"])
        self.assertIsNone(self._results(self.student)[str(coding.id)]["score"])
        Submission.objects.filter(pk=pending.pk).update(status="WA", score=0)
        self.assertEqual(self._results(self.student)[str(coding.id)]["score"], 55)
        self.assertIsNone(self._results(self.other)[str(coding.id)]["score"])

    def test_matches_gradebook(self):
        self._sit(self.student, 7)
        coding = self._contest('Lab', 'coding', results_published=True)
        self._coding_submission(coding)
        with CaptureQueriesContext(connection) as queries:
            mine = self._results(self.student)
        submission_reads = [
            query["sql"] for query in queries
            if f'FROM "{Submission._meta.db_table}"' in query["sql"]
        ]
        self.assertEqual(len(submission_reads), 1)
        self.assertIn('"user_id"', submission_reads[0].partition(" WHERE ")[2])
        self.client.force_authenticate(self.owner)
        gradebook = self.client.get(
            reverse('classrooms:classroom-gradebook', kwargs={'id': self.classroom.uuid})
        ).json()['data']
        row = next(s for s in gradebook['students'] if s['user_id'] == self.student.id)
        max_by_id = {c['id']: c['max_score'] for c in gradebook['contests']}
        for contest in (self.paper, coding):
            cid = str(contest.id)
            self.assertEqual(mine[cid]['score'], row['scores'][cid])
            self.assertEqual(mine[cid]['max_score'], max_by_id[cid])
        self.assertEqual(mine[str(coding.id)]['score'], 55.0)

    def test_non_member_forbidden(self):
        self.client.force_authenticate(self.outsider)
        detail = self.client.get(
            reverse('classrooms:classroom-detail', kwargs={'id': self.classroom.uuid})
        )
        self.assertEqual(self.client.get(self.url).status_code, detail.status_code)
        self.assertIn(detail.status_code, (403, 404))
