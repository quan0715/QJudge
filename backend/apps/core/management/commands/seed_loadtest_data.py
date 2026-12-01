"""
Management command to seed load-test data.
Creates a classroom with 200 students, one teacher, a paper exam and a coding contest.
"""
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from datetime import timedelta

from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.classrooms.services.invite_codes import generate_invite_code
from apps.contests.services.participant_state import reset_participant_exam_record
from apps.users.models import UserProfile
from apps.core.management.seed_problems import bind_seed_problem
from apps.problems.models import CodingProblem, TestCase, LanguageConfig
from apps.question_bank.question_assets import ensure_contest_binding_for_exam_question, write_coding_content_to_asset
from apps.contests.models import Contest, ContestParticipant, ExamQuestion

User = get_user_model()

NUM_STUDENTS = 200
STUDENT_PASSWORD = "loadtest123"
TEACHER_USERNAME = "lt_teacher"
TEACHER_PASSWORD = "loadtest123"
CONTEST_NAME = "Load Test Exam"
CODING_CONTEST_NAME = "Load Test Coding"


class Command(BaseCommand):
    help = "Seed a load-test classroom with a paper exam and a coding contest"

    def handle(self, *args, **options):
        self.stdout.write("=== Seeding load-test data ===")
        teacher = self._create_teacher()
        classroom, _ = Classroom.objects.get_or_create(
            owner=teacher, name="Load Test Classroom", defaults={"invite_code": generate_invite_code},
        )
        students = self._create_students()
        ClassroomMember.objects.bulk_create(
            [ClassroomMember(classroom=classroom, user=user) for user in students],
            ignore_conflicts=True,
        )
        problems = self._create_problems(teacher)
        with transaction.atomic():
            contests = self._create_contests(teacher, problems)
            for contest in contests:
                ClassroomContest.objects.get_or_create(classroom=classroom, contest=contest)
        attempts = ContestParticipant.objects.filter(contest__in=contests, user__in=students)
        for attempt in attempts:
            reset_participant_exam_record(
                attempt, activity_user=teacher, activity_details="Load-test fixture reset",
            )
        self.stdout.write(self.style.SUCCESS("=== Load-test seed complete ==="))

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------
    def _create_teacher(self):
        user, created = User.objects.get_or_create(
            username=TEACHER_USERNAME,
            defaults={
                "email": "lt_teacher@test.com",
                "role": "teacher",
            },
        )
        user.set_password(TEACHER_PASSWORD)
        user.email = "lt_teacher@test.com"
        user.role = "teacher"
        user.save()
        UserProfile.objects.get_or_create(user=user)
        self.stdout.write(f"  {'Created' if created else 'Updated'} teacher: {TEACHER_USERNAME}")
        return user

    def _create_students(self):
        self.stdout.write(f"Creating {NUM_STUDENTS} student accounts ...")
        students = []
        for i in range(1, NUM_STUDENTS + 1):
            username = f"lt_{i:03d}"
            email = f"lt_{i:03d}@test.com"
            user, _ = User.objects.get_or_create(
                username=username,
                defaults={"email": email, "role": "student"},
            )
            user.set_password(STUDENT_PASSWORD)
            user.email = email
            user.role = "student"
            user.save()
            UserProfile.objects.get_or_create(user=user)
            students.append(user)
        self.stdout.write(self.style.SUCCESS(f"  {NUM_STUDENTS} students ready"))
        return students

    # ------------------------------------------------------------------
    # Reuse E2E coding problems by slug when present.
    # ------------------------------------------------------------------
    def _create_problems(self, teacher):
        self.stdout.write("Ensuring coding problems exist ...")
        admin = User.objects.filter(is_superuser=True).first() or teacher

        problems_spec = [
            {
                "title": "A+B Problem",
                "slug": "a-plus-b",
                "difficulty": "easy",
                "order": 1,
                "tests": [("1 2", "3", True, 30), ("10 20", "30", False, 30), ("-100 100", "0", False, 40)],
                "template": '#include <iostream>\nusing namespace std;\nint main(){int a,b;cin>>a>>b;cout<<a+b<<endl;}',
            },
            {
                "title": "Hello World",
                "slug": "hello-world",
                "difficulty": "easy",
                "order": 2,
                "tests": [("", "Hello, World!", True, 100)],
                "template": '#include <iostream>\nusing namespace std;\nint main(){cout<<"Hello, World!"<<endl;}',
            },
            {
                "title": "Factorial",
                "slug": "factorial",
                "difficulty": "medium",
                "order": 3,
                "tests": [("5", "120", True, 50), ("0", "1", False, 25), ("10", "3628800", False, 25)],
                "template": '#include <iostream>\nusing namespace std;\nint main(){int n;cin>>n;int r=1;for(int i=2;i<=n;i++)r*=i;cout<<r<<endl;}',
            },
        ]

        problems = []
        for spec in problems_spec:
            prob, created = CodingProblem.objects.get_or_create(
                slug=spec["slug"],
                defaults={
                    "time_limit": 1000,
                    "memory_limit": 128,
                    "created_by": admin,
                    "order": spec["order"],
                },
            )
            if created:
                asset = write_coding_content_to_asset(
                    owner=admin, title=spec["title"], prompt=f"{spec['title']} 壓測用",
                    difficulty=spec["difficulty"],
                    content_fields={
                        "description": f"{spec['title']} 壓測用",
                        "input_description": "", "output_description": "", "hint": "",
                    },
                )
                prob.question_asset = asset
                prob.save(update_fields=["question_asset"])
                for idx, (inp, out, sample, weight) in enumerate(spec["tests"]):
                    TestCase.objects.create(
                        problem=prob, input_data=inp, output_data=out,
                        is_sample=sample, is_hidden=not sample, weight_percent=weight, order=idx + 1,
                    )
                LanguageConfig.objects.create(
                    problem=prob, language="cpp", is_enabled=True,
                    template_code=spec["template"],
                )
            problems.append(prob)
            self.stdout.write(f"  {'Created' if created else 'Exists'}: {spec['title']}")
        return problems

    # ------------------------------------------------------------------
    # Contest + exam questions
    # ------------------------------------------------------------------
    def _create_contests(self, teacher, problems):
        now = timezone.now()
        contest_defaults = {
            "start_time": now - timedelta(hours=1),
            "end_time": now + timedelta(hours=3),
            "status": "published",
            "scoreboard_visible_during_contest": True,
        }
        paper_contest, _ = Contest.objects.update_or_create(
            owner=teacher, name=CONTEST_NAME,
            defaults={
                **contest_defaults,
                "description": "200-user load test exam",
                "contest_type": "paper_exam",
                "cheat_detection_enabled": True,
            },
        )
        coding_contest, _ = Contest.objects.update_or_create(
            owner=teacher, name=CODING_CONTEST_NAME,
            defaults={
                **contest_defaults,
                "description": "200-user load test coding contest",
                "contest_type": "coding",
                "cheat_detection_enabled": False,
            },
        )
        for idx, problem in enumerate(problems):
            bind_seed_problem(paper_contest, problem, idx)
            bind_seed_problem(coding_contest, problem, idx)

        # Paper exam questions
        paper_questions = [
            {"order": 0, "question_type": "single_choice", "prompt": "1 + 1 = ?",
             "options": ["1", "2", "3", "4"], "correct_answer": 1, "score": 10},
            {"order": 1, "question_type": "true_false", "prompt": "Python is a programming language.",
             "options": ["True", "False"], "correct_answer": 0, "score": 10},
            {"order": 2, "question_type": "single_choice", "prompt": "Which is O(n log n)?",
             "options": ["Bubble Sort", "Merge Sort", "Insertion Sort", "Selection Sort"],
             "correct_answer": 1, "score": 10},
            {"order": 3, "question_type": "true_false", "prompt": "HTTP is stateful.",
             "options": ["True", "False"], "correct_answer": 1, "score": 10},
            {"order": 4, "question_type": "short_answer", "prompt": "What does CPU stand for?",
             "options": [], "correct_answer": "Central Processing Unit", "score": 10},
        ]
        for q in paper_questions:
            question, _ = ExamQuestion.objects.get_or_create(
                contest=paper_contest, order=q["order"],
                defaults={k: v for k, v in q.items() if k != "order"},
            )
            ensure_contest_binding_for_exam_question(exam_question=question, actor=teacher)

        self.stdout.write(self.style.SUCCESS(
            f"  Contest '{CONTEST_NAME}' ready (id={paper_contest.id})"
        ))
        self.stdout.write(self.style.SUCCESS(
            f"  Contest '{CODING_CONTEST_NAME}' ready (id={coding_contest.id})"
        ))
        return paper_contest, coding_contest
