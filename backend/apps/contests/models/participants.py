"""Contest participant state models."""
from __future__ import annotations
import uuid

from django.contrib.auth import get_user_model
from django.db import models

User = get_user_model()


class ExamStatus(models.TextChoices):
    """Explicit state for student exam participation."""
    NOT_STARTED = 'not_started', '未開始'
    IN_PROGRESS = 'in_progress', '進行中'
    PAUSED = 'paused', '暫停'
    LOCKED = 'locked', '已鎖定'
    SUBMITTED = 'submitted', '已交卷'


class ContestParticipant(models.Model):
    """
    Participant in a contest (registration record).
    Also known as ContestRegistration in API documentation.
    """
    contest = models.ForeignKey("contests.Contest", on_delete=models.CASCADE, related_name='registrations')
    user = models.ForeignKey(User, on_delete=models.CASCADE)

    joined_at = models.DateTimeField(auto_now_add=True, verbose_name='加入時間')
    # Sticky across resets. Null denotes check-in only or a legacy record.
    started_as_student = models.BooleanField(null=True, editable=False)
    started_at = models.DateTimeField(null=True, blank=True, verbose_name='開始時間')
    left_at = models.DateTimeField(null=True, blank=True, verbose_name='離開時間')
    integrity_attempt_id = models.UUIDField(default=uuid.uuid4, editable=False)
    # Snapshot the address as an HMAC at hand-in. Never backfill historical attempts.
    pending_report_hash = models.CharField(max_length=64, null=True, editable=False)

    # Locking metadata (needed for manual proctor action and audit)
    locked_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name='鎖定時間'
    )
    lock_reason = models.TextField(
        blank=True,
        verbose_name='鎖定原因'
    )

    violation_count = models.IntegerField(default=0, verbose_name='違規次數')
    submit_reason = models.TextField(
        blank=True,
        default='',
        verbose_name='交卷原因',
        help_text='手動或系統自動交卷原因'
    )

    # Explicit exam state (primary state field for UI)
    exam_status = models.CharField(
        max_length=20,
        choices=ExamStatus.choices,
        default=ExamStatus.NOT_STARTED,
        verbose_name='考試狀態',
        help_text='學生考試狀態：未開始/進行中/暫停/已鎖定/已交卷'
    )
    @property
    def has_finished_exam(self):
        return self.exam_status == ExamStatus.SUBMITTED

    class Meta:
        db_table = 'contest_participants'
        verbose_name = '考試參與者'
        verbose_name_plural = '考試參與者'
        unique_together = ['contest', 'user']


class PracticeRetakePolicy(models.Model):
    """Explicit opt-in for practice exams only. Never inherited by copied contests."""
    contest = models.OneToOneField("contests.Contest", primary_key=True, on_delete=models.CASCADE)


class CodingRetake(models.Model):
    """Record the finished attempt and who authorized a fresh one."""
    attempt_id = models.UUIDField(primary_key=True, editable=False)
    participant = models.ForeignKey(ContestParticipant, on_delete=models.CASCADE, related_name="retakes")
    granted_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name="+")
    granted_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField()
    submitted_at = models.DateTimeField()
    submit_reason = models.TextField(blank=True)
    violation_count = models.IntegerField()


class ExamExperienceFeedback(models.Model):
    """Optional product feedback, kept separate from answers and grading."""
    participant = models.ForeignKey(ContestParticipant, on_delete=models.CASCADE, related_name="+")
    attempt_id = models.UUIDField(editable=False)
    rating = models.PositiveSmallIntegerField()
    comment = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["participant", "attempt_id"], name="exam_feedback_per_attempt"),
            models.CheckConstraint(condition=models.Q(rating__range=(1, 5)), name="exam_feedback_valid_rating"),
        ]
