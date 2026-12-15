"""
Models for classrooms.
"""
import uuid
from django.db import models, transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.contrib.auth import get_user_model

User = get_user_model()


class Classroom(models.Model):
    """
    A classroom represents a course (e.g. "Data Structures 2026 Fall").
    """
    uuid = models.UUIDField(
        default=uuid.uuid4,
        unique=True,
        editable=False,
        db_index=True,
        verbose_name='UUID',
    )
    name = models.CharField(max_length=255, verbose_name='名稱')
    description = models.TextField(blank=True, verbose_name='描述')
    owner = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name='owned_classrooms',
        verbose_name='建立者',
    )
    invite_code = models.CharField(
        max_length=8,
        unique=True,
        verbose_name='邀請碼',
    )
    invite_code_enabled = models.BooleanField(
        default=True,
        verbose_name='邀請碼啟用',
    )
    icon = models.CharField(
        max_length=32,
        blank=True,
        default='',
        verbose_name='圖示',
    )
    cover_url = models.URLField(
        blank=True,
        default='',
        verbose_name='封面圖片 URL',
    )
    is_archived = models.BooleanField(
        default=False,
        db_index=True,
        verbose_name='已封存',
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='建立時間')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='更新時間')

    members = models.ManyToManyField(
        User,
        through='ClassroomMember',
        related_name='joined_classrooms',
        verbose_name='成員',
    )

    class Meta:
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        # The legacy owner field records provenance only, never ongoing access.
        if not self._state.adding:
            return super().save(*args, **kwargs)
        if not self.owner_id:
            raise ValueError("A new classroom needs an initial teacher.")
        with transaction.atomic():
            super().save(*args, **kwargs)
            self.memberships.create(user_id=self.owner_id, role="teacher")

    def __str__(self):
        return self.name


class ClassroomMember(models.Model):
    """
    Through-model for classroom membership.
    """
    ROLE_CHOICES = [
        ('student', 'Student'),
        ('ta', 'TA'),
        ('teacher', 'Teacher'),
    ]

    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name='memberships',
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='classroom_memberships',
    )
    role = models.CharField(
        max_length=10,
        choices=ROLE_CHOICES,
        default='student',
        verbose_name='角色',
    )
    joined_at = models.DateTimeField(auto_now_add=True, verbose_name='加入時間')

    class Meta:
        unique_together = ['classroom', 'user']

    def __str__(self):
        return f'{self.user.username} in {self.classroom.name} ({self.role})'


@receiver(post_delete, sender=ClassroomMember)
def protect_teacher_on_account_deletion(sender, instance, origin, using, **kwargs):
    """User deletion cascades bypass the membership API, including bulk deletes."""
    if instance.role != "teacher":
        return
    if not isinstance(origin, User) and getattr(origin, "model", None) is not User:
        return
    room = Classroom.objects.using(using).select_for_update().get(pk=instance.classroom_id)
    if not room.memberships.using(using).filter(role="teacher").exists():
        raise models.ProtectedError("請先為教室指派其他教師。", [room])


class ClassroomContest(models.Model):
    """
    Binding between a classroom and a contest.
    """
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name='classroom_contests',
    )
    contest = models.ForeignKey(
        'contests.Contest',
        on_delete=models.CASCADE,
        related_name='classroom_bindings',
    )
    bound_at = models.DateTimeField(auto_now_add=True, verbose_name='綁定時間')

    class Meta:
        unique_together = ['classroom', 'contest']
        constraints = [
            models.UniqueConstraint(
                fields=['contest'],
                name='unique_classroom_binding_per_contest',
            ),
        ]

    def __str__(self):
        return f'{self.classroom.name} ↔ {self.contest.name}'


class ClassroomAnnouncement(models.Model):
    """
    Announcement for a classroom.
    """
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name='announcements',
        verbose_name='教室',
    )
    title = models.CharField(max_length=255, verbose_name='標題')
    content = models.TextField(verbose_name='內容')
    is_pinned = models.BooleanField(default=False, verbose_name='置頂')
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_classroom_announcements',
        verbose_name='發布者',
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name='發布時間')
    updated_at = models.DateTimeField(auto_now=True, verbose_name='更新時間')

    class Meta:
        ordering = ['-is_pinned', '-created_at']

    def __str__(self):
        return self.title
