from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.contests.models import Contest, ContestParticipant, ExamStatus

User = get_user_model()


class BoundContestSubmittedCountTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username='bp_owner', email='bp_owner@test.com', password='pw', role='teacher'
        )
        self.ta = User.objects.create_user(username='bp_ta', email='bp_ta@test.com', password='pw')
        self.staff = User.objects.create_user(
            username='bp_staff', email='bp_staff@test.com', password='pw', is_staff=True
        )
        self.students = [
            User.objects.create_user(
                username=f'bp_s{i}', email=f'bp_s{i}@test.com', password='pw'
            )
            for i in range(3)
        ]
        self.classroom = Classroom.objects.create(
            name='Progress', owner=self.owner, invite_code='PROGRS01'
        )
        ClassroomMember.objects.create(classroom=self.classroom, user=self.ta, role='ta')
        for student in self.students:
            ClassroomMember.objects.create(
                classroom=self.classroom, user=student, role='student'
            )
        now = timezone.now()
        self.contest = Contest.objects.create(
            name='Midterm',
            contest_type='paper_exam',
            status='published',
            start_time=now - timedelta(hours=1),
            end_time=now + timedelta(hours=1),
            owner=self.owner,
        )
        ClassroomContest.objects.create(classroom=self.classroom, contest=self.contest)
        for index, student in enumerate(self.students):
            ContestParticipant.objects.create(
                contest=self.contest,
                user=student,
                exam_status=ExamStatus.SUBMITTED if index < 2 else ExamStatus.IN_PROGRESS,
                started_at=now,
            )
        self.detail_url = reverse('classrooms:classroom-detail', kwargs={'id': self.classroom.uuid})
        self.contests_url = reverse(
            'classrooms:classroom-list-contests', kwargs={'id': self.classroom.uuid}
        )

    def _detail_count(self, user):
        self.client.force_authenticate(user)
        response = self.client.get(self.detail_url)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['data']['contests'][0]['submitted_count']

    def _list_count(self, user):
        self.client.force_authenticate(user)
        response = self.client.get(self.contests_url)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['data'][0]['submitted_count']

    def test_owner_sees_submitted_count(self):
        self.assertEqual(self._detail_count(self.owner), 2)

    def test_ta_and_staff_see_submitted_count(self):
        self.assertEqual(self._detail_count(self.ta), 2)
        self.assertEqual(self._detail_count(self.staff), 2)

    def test_student_gets_null_submitted_count(self):
        self.assertIsNone(self._detail_count(self.students[0]))

    def test_list_contests_action_follows_same_gate(self):
        self.assertEqual(self._list_count(self.owner), 2)
        self.assertIsNone(self._list_count(self.students[0]))
