"""
Models for question bank domain.
"""
import uuid

from django.conf import settings
from django.db import models
from django.db.models import UniqueConstraint

from .problem_labels import label_for_contest_problem_order


class QuestionBank(models.Model):
    class Category(models.TextChoices):
        CODING = "coding", "Coding"
        EXAM = "exam", "Exam"

    uuid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="question_banks",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    icon = models.CharField(max_length=32, blank=True, default="")
    cover_url = models.URLField(blank=True, default="")
    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.CODING,
        db_index=True,
    )
    is_archived = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "question_banks"
        ordering = ["-updated_at", "id"]
        indexes = [
            models.Index(fields=["owner", "category"]),
        ]

    def __str__(self):
        return f"{self.name} ({self.owner.username})"


def preserve_exam_assets(collector, field, assets, using):
    """Keep questions referenced by exams, cascade private assets as before."""
    in_use = assets.filter(
        models.Q(contest_bindings__isnull=False) | models.Q(exam_question_adapters__isnull=False)
    ).values("pk")
    models.SET_NULL(collector, field, assets.filter(pk__in=in_use), using)
    models.CASCADE(collector, field, assets.exclude(pk__in=in_use), using)


class QuestionAsset(models.Model):
    class AssetType(models.TextChoices):
        CODING = "coding", "Coding"
        TRUE_FALSE = "true_false", "True/False"
        SINGLE_CHOICE = "single_choice", "Single Choice"
        MULTIPLE_CHOICE = "multiple_choice", "Multiple Choice"
        SHORT_ANSWER = "short_answer", "Short Answer"
        ESSAY = "essay", "Essay"
        READING_SET = "reading_set", "Reading Set"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=preserve_exam_assets,
        null=True,
        related_name="question_assets",
    )
    asset_type = models.CharField(
        max_length=32,
        choices=AssetType.choices,
        db_index=True,
    )
    title = models.CharField(max_length=255, blank=True, default="")
    prompt = models.TextField(blank=True, default="")
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "question_assets"
        ordering = ["-updated_at", "id"]
        indexes = [
            models.Index(fields=["owner", "asset_type"]),
        ]

    def __str__(self):
        return f"{self.asset_type}:{self.id}"


class QuestionBankMembership(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bank = models.ForeignKey(
        QuestionBank,
        on_delete=models.CASCADE,
        related_name="asset_memberships",
    )
    question_asset = models.ForeignKey(
        QuestionAsset,
        on_delete=models.CASCADE,
        related_name="bank_memberships",
    )
    order = models.IntegerField(default=0)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="added_question_bank_memberships",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "question_bank_memberships"
        ordering = ["order", "created_at"]
        constraints = [
            UniqueConstraint(
                fields=["bank", "question_asset"],
                name="unique_bank_membership_per_asset",
            ),
        ]

    def __str__(self):
        return f"{self.bank_id}:{self.question_asset_id}"


class ContestQuestionBinding(models.Model):
    """
    Unified contest-question link.

    For coding problems: ``coding_problem`` FK points to the execution adapter
    (CodingProblem) that owns test cases, language configs, etc.
    For exam questions: ``exam_question`` points to the paper-exam adapter.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contest = models.ForeignKey(
        "contests.Contest",
        on_delete=models.CASCADE,
        related_name="question_bindings",
    )
    question_asset = models.ForeignKey(
        QuestionAsset,
        on_delete=models.CASCADE,
        related_name="contest_bindings",
    )

    # -- Execution adapter links --
    coding_problem = models.ForeignKey(
        "problems.CodingProblem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="contest_bindings",
        help_text="For coding-type bindings: the execution adapter that owns test cases, etc.",
    )

    exam_question = models.OneToOneField(
        "contests.ExamQuestion",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="question_binding",
    )

    source_language = models.CharField(max_length=16, blank=True, default='')
    binding_type = models.CharField(max_length=32, choices=QuestionAsset.AssetType.choices)
    order = models.IntegerField(default=0)
    score = models.PositiveIntegerField(default=100)

    # -- Source tracking --
    source_bank_id = models.UUIDField(null=True, blank=True)
    source_bank_name = models.CharField(max_length=255, blank=True, default="")
    source_question_id = models.UUIDField(null=True, blank=True)
    source_mode = models.CharField(max_length=20, blank=True, default="manual")

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_contest_question_bindings",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def label(self) -> str:
        return label_for_contest_problem_order(self.order)

    class Meta:
        db_table = "contest_question_bindings"
        ordering = ["order", "created_at"]
        indexes = [
            models.Index(fields=["contest", "order"]),
            models.Index(fields=["question_asset"]),
            models.Index(fields=["coding_problem"]),
        ]

    def __str__(self):
        return f"{self.contest_id}:{self.question_asset_id}"


class ContestQuestionTranslation(models.Model):
    """One language of a question or the contest instructions. Scoring always uses the original."""

    binding = models.ForeignKey(
        ContestQuestionBinding, on_delete=models.CASCADE, related_name="translations", null=True,
    )
    contest = models.ForeignKey(
        "contests.Contest", on_delete=models.CASCADE, related_name="translations", null=True,
    )
    language = models.CharField(max_length=16)
    fields = models.JSONField(default=dict)
    source_hashes = models.JSONField(default=dict)
    manual_fields = models.JSONField(default=list)
    suggestions = models.JSONField(default=dict)
    status = models.CharField(max_length=12, default="idle")
    job_id = models.UUIDField(null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["binding", "language"], name="contest_question_translation_locale"),
            models.UniqueConstraint(fields=["contest", "language"], name="contest_instruction_locale"),
            models.CheckConstraint(
                condition=models.Q(binding__isnull=True, contest__isnull=False)
                | models.Q(binding__isnull=False, contest__isnull=True),
                name="contest_translation_one_owner",
            ),
        ]
