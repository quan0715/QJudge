"""Core contest model."""
from __future__ import annotations

import uuid as uuid_lib
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import models

from ..managers import ContestQuerySet

User = get_user_model()


class Contest(models.Model):
    """
    Contest or Exam model.
    Supports both competition and exam modes with flexible creation flow.
    """
    id = models.UUIDField(primary_key=True, default=uuid_lib.uuid4, editable=False)

    # Basic info - name is the only required field for creation
    name = models.CharField(max_length=255, blank=True, default='', verbose_name='名稱')
    description = models.TextField(blank=True, verbose_name='描述')
    rules = models.TextField(blank=True, verbose_name='競賽規定')

    source_language = models.CharField(max_length=16, blank=True, default='')

    # Time settings - nullable for MVP creation flow (can be set later)
    start_time = models.DateTimeField(null=True, blank=True, verbose_name='開始時間')
    end_time = models.DateTimeField(null=True, blank=True, verbose_name='結束時間')
    individual_duration_minutes = models.PositiveIntegerField(null=True, blank=True)

    schedule_revision = models.PositiveIntegerField(default=1)

    # Owner/creator
    owner = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name='owned_contests',
        verbose_name='主辦者',
        null=True,
        blank=True
    )

    seating_enabled = models.BooleanField(default=False)
    attendance_patrol = models.BooleanField(default=False)
    attendance_proctor_only = models.BooleanField(default=False)
    attendance_check_enabled = models.BooleanField(
        default=False,
        verbose_name='啟用 QR 簽到簽退',
        help_text='啟用後學生需先完成 QR 簽到與現場照片佐證才可開始考試',
    )
    ATTENDANCE_PHOTO_POLICY_CHOICES = [
        ('room', 'Room photo'),
        ('room_and_selfie', 'Room and selfie photos'),
    ]
    attendance_photo_policy = models.CharField(
        max_length=24,
        choices=ATTENDANCE_PHOTO_POLICY_CHOICES,
        default='room',
        verbose_name='簽到佐證照片策略',
        help_text='room: 後鏡頭拍攝現場; room_and_selfie: 後鏡頭現場與前鏡頭本人各一張',
    )

    # Publication status; the schedule determines whether a contest has ended.
    STATUS_CHOICES = [
        ('draft', 'Draft'),
        ('published', 'Published'),
    ]
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='draft',
        db_index=True,
        verbose_name='狀態',
        help_text='draft: 草稿未發布；published: 已發布，依開始與結束時間決定是否可作答'
    )

    allow_multiple_joins = models.BooleanField(default=False, verbose_name='允許多次加入')
    expand_question_numbers = models.BooleanField(default=False, verbose_name='展開題號')

    # Contest type
    CONTEST_TYPE_CHOICES = [
        ('coding', 'Coding Test'),
        ('paper_exam', 'Paper Exam'),
    ]
    contest_type = models.CharField(
        max_length=15,
        choices=CONTEST_TYPE_CHOICES,
        default='coding',
        verbose_name='比賽類型',
        help_text='coding: 程式題; paper_exam: 紙筆題考試'
    )

    # Cheat detection settings
    cheat_detection_enabled = models.BooleanField(
        default=False,
        verbose_name='啟用防作弊模式',
        help_text='啟用全螢幕與防失焦的嚴格防作弊模式'
    )
    webcam_required = models.BooleanField(
        default=False,
        verbose_name='要求 Webcam',
        help_text='嚴格考試模式下，考生除了分享螢幕，也須開啟 Webcam',
    )
    # Scoreboard settings
    scoreboard_visible_during_contest = models.BooleanField(
        default=False,
        verbose_name='比賽中顯示排行榜',
        help_text='False: 學生只能看自己成績；True: 學生可看完整排行榜'
    )

    # Preserve the physical column across rolling upgrades and rollback.
    manual_results = models.BooleanField(
        db_column="legacy_manual_results", default=False, db_default=False, editable=False,
    )
    results_published = models.BooleanField(
        default=False,
        verbose_name='成績已公布',
        help_text='TA 完成批改後手動設為 True，學生才能查看成績'
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name='建立時間')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='更新時間')

    # Keep the mode explicit. Removing the last assigned user must never open the exam.
    restrict_students = models.BooleanField(default=False)
    assigned_students = models.ManyToManyField(User, blank=True, related_name="assigned_exams")

    participants = models.ManyToManyField(
        User,
        through='ContestParticipant',
        related_name='participated_contests',
        verbose_name='參與者'
    )

    objects = ContestQuerySet.as_manager()

    class Meta:
        db_table = 'contests'
        verbose_name = '考試'
        verbose_name_plural = '考試'
        ordering = ['-created_at']

    def candidate_deadline(self, started_at):
        """Before entry this is the last start, afterwards the personal cutoff."""
        if not self.individual_duration_minutes:
            return self.end_time
        duration = timedelta(minutes=self.individual_duration_minutes)
        if started_at:
            return started_at + duration
        return self.end_time - duration if self.end_time else None

    def __str__(self):
        return self.name

    @property
    def can_download_my_report(self):
        """Participants can always download their report after submission."""
        return True

    @property
    def report_includes_grading(self):
        """
        Whether the student report should include grading details
        (scores, correct answers, TA feedback).
        Automatic fixed-time coding exams issue a receipt until the last verdict.
        """
        if self.contest_type == 'paper_exam' or (self.automatic_results and not self.individual_duration_minutes):
            return self.results_published
        return True

    @property
    def automatic_results(self) -> bool:
        return self.contest_type == "coding" and not self.manual_results


class ExamDomainPlan(models.Model):
    """Ordered, exam-local labels and the paper question or coding binding UUIDs they cover."""

    contest = models.OneToOneField(Contest, on_delete=models.CASCADE, primary_key=True)
    revision = models.PositiveIntegerField(default=0)
    domains = models.JSONField(default=list)


class ExamSeatPlan(models.Model):
    contest = models.OneToOneField(Contest, on_delete=models.CASCADE, primary_key=True)
    grid = models.JSONField()
    doors = models.JSONField(default=dict, blank=True)
    excluded_user_ids = models.JSONField(default=list, blank=True)
    version = models.PositiveIntegerField()
