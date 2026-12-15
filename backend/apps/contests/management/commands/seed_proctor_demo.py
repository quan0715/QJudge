"""Dev fixtures for checking the teacher's proctor screens with a full room.

Copies one paper exam into two contests in a demo classroom of its own: one
running now and one starting in two hours. Fake students fill every attempt state, and the
running exam replays the source's exam events on them, shifted into its window.
Re-running replaces the previous set. Prints the URLs as JSON.

    python manage.py seed_proctor_demo [--source <contest id>] [--students 36]
"""
import json
import random
import uuid
from datetime import datetime, timedelta, timezone as dt_timezone

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.contests.models import Contest, ContestParticipant, ExamEvent
from apps.contests.management.commands.seed_exam_shell_states import Command as ShellStates, copy_fields

User = get_user_model()

PREFIX = "[監考示範] "
EMAIL_DOMAIN = "proctor-demo.example.test"
SURNAMES = "陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周"
GIVEN = ["子晴", "宇翔", "冠廷", "怡君", "承恩", "詠晴", "柏翰", "品妤", "家豪", "雅婷", "彥廷", "思妤", "俊宏", "欣怡", "宥辰", "芷涵", "建宏", "語彤"]
# Share of the room in each attempt state while the exam runs; the rest have handed in.
RUNNING_MIX = {"in_progress": 0.6, "paused": 0.03, "locked": 0.06, "not_started": 0.11}


class Command(BaseCommand):
    help = "Create a running and an upcoming paper exam full of fake students for the proctor screens."

    def add_arguments(self, parser):
        parser.add_argument("--source", help="Source paper exam id (default: the paper exam with the most exam events).")
        parser.add_argument("--students", type=int, default=36)

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Dev only: this command deletes and recreates contests.")
        source = self._source(options["source"])
        binding = ClassroomContest.objects.filter(contest=source).select_related("classroom").first()
        if not binding:
            raise CommandError(f"{source.name} is not in a classroom.")
        rng = random.Random(7)

        with transaction.atomic():
            Contest.objects.filter(name__startswith=PREFIX).delete()
            Classroom.objects.filter(name__startswith=PREFIX).delete()
            students = self._students(options["students"], rng)
            classroom = self._classroom(binding.classroom, students)
            now = timezone.now()
            running = self._clone(source, classroom, "進行中", now - timedelta(minutes=45), now + timedelta(minutes=45))
            upcoming = self._clone(source, classroom, "即將開始", now + timedelta(hours=2), now + timedelta(hours=3, minutes=30))
            self._fill_running(source, running, students, now, rng)
            ContestParticipant.objects.bulk_create(
                ContestParticipant(contest=upcoming, user=user, exam_status="not_started") for user in students
            )

        base = f"/classrooms/{classroom.uuid}/contest"
        self.stdout.write(json.dumps({
            "running": f"{base}/{running.id}/admin/proctor",
            "upcoming": f"{base}/{upcoming.id}/admin/proctor",
        }, ensure_ascii=False))

    def _source(self, contest_id):
        if contest_id:
            return Contest.objects.get(id=contest_id, contest_type="paper_exam")
        source = (
            Contest.objects.filter(contest_type="paper_exam").exclude(name__startswith=PREFIX)
            .annotate(n=Count("exam_events")).filter(n__gt=0).order_by("-n").first()
        )
        if not source:
            raise CommandError("No paper exam with exam events to copy; pass --source.")
        return source

    def _classroom(self, source_classroom, students):
        """The source classroom's teachers, and only the fake students, so no real student shows up in the demo."""
        classroom = Classroom.objects.create(name=f"{PREFIX}示範班", owner=source_classroom.memberships.filter(role="teacher").first().user, icon=source_classroom.icon)
        staff = ClassroomMember.objects.filter(classroom=source_classroom).exclude(role="student").exclude(user_id=classroom.owner_id)
        ClassroomMember.objects.bulk_create(
            [ClassroomMember(classroom=classroom, user_id=member.user_id, role=member.role) for member in staff]
            + [ClassroomMember(classroom=classroom, user=user, role="student") for user in students]
        )
        return classroom

    def _students(self, count, rng):
        users = []
        for index in range(1, count + 1):
            username = f"demo{index:03d}"
            user, created = User.objects.get_or_create(
                username=username, defaults={"email": f"{username}@{EMAIL_DOMAIN}", "role": "student"},
            )
            if created:
                user.set_unusable_password()
                user.save(update_fields=["password"])
            user.profile.display_name = rng.choice(SURNAMES) + rng.choice(GIVEN)
            user.profile.save(update_fields=["display_name"])
            users.append(user)
        return users

    def _clone(self, source, classroom, label, start, end):
        contest = Contest.objects.create(**{
            **copy_fields(source, {"id", "created_at", "updated_at", "schedule_revision"}),
            "name": f"{PREFIX}{source.name}（{label}）",
            "status": "published",
            "start_time": start,
            "end_time": end,
            "results_published": False,
        })
        ClassroomContest.objects.create(classroom=classroom, contest=contest)
        ShellStates()._copy_paper(source, contest)
        return contest

    def _fill_running(self, source, contest, students, now, rng):
        counts = {state: round(len(students) * share) for state, share in RUNNING_MIX.items()}
        states = [state for state, n in counts.items() for _ in range(n)]
        states += ["submitted"] * (len(students) - len(states))
        rng.shuffle(states)
        start = contest.start_time

        # The students who caused the most trouble in the source exam lend their events to the ones still in the room.
        donors = list(
            ContestParticipant.objects.filter(contest=source, violation_count__gt=0).order_by("-violation_count")
        )
        for user, state in zip(students, states):
            joined = state != "not_started"
            donor = donors.pop(0) if joined and donors and rng.random() < 0.55 else None
            ContestParticipant.objects.create(
                contest=contest, user=user, exam_status=state,
                started_at=start + timedelta(minutes=rng.randint(0, 8)) if joined else None,
                left_at=now - timedelta(minutes=rng.randint(1, 20)) if state == "submitted" else None,
                locked_at=now - timedelta(minutes=rng.randint(1, 15)) if state == "locked" else None,
                lock_reason="多次離開考試畫面" if state == "locked" else "",
                violation_count=donor.violation_count if donor else 0,
            )
            if donor:
                self._replay_events(source, contest, donor.user_id, user, now)

    def _replay_events(self, source, contest, donor_id, user, now):
        shift = contest.start_time - source.start_time
        incidents = {}
        events = []
        for event in ExamEvent.objects.filter(contest=source, user_id=donor_id).order_by("created_at"):
            occurred = (
                datetime.fromtimestamp(event.client_occurred_at_ms / 1000, tz=dt_timezone.utc)
                if event.client_occurred_at_ms is not None else event.created_at
            ) + shift
            if occurred > now:
                continue
            incident = incidents.setdefault(event.incident_id, uuid.uuid4()) if event.incident_id else None
            events.append(ExamEvent(
                **copy_fields(event, {"id", "contest", "user", "integrity_run", "integrity_command_id", "incident_id", "created_at", "client_occurred_at_ms"}),
                contest=contest, user=user, incident_id=incident,
                client_occurred_at_ms=int(occurred.timestamp() * 1000),
            ))
        created = ExamEvent.objects.bulk_create(events)
        for event in created:
            ExamEvent.objects.filter(id=event.id).update(
                created_at=datetime.fromtimestamp(event.client_occurred_at_ms / 1000, tz=dt_timezone.utc),
            )
