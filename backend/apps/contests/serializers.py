"""
Serializers for contests app.
"""
from drf_spectacular.utils import extend_schema_field, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import APIException
from django.utils import timezone
from .services import integrity_event_projection as projection
from .models import (
    Contest,
    ExamQuestion,
    ExamQuestionAnswerFormat,
    ExamQuestionGroup,
    ExamQuestionType,
    ContestParticipant,
    ContestAnnouncement,
    ExamStatus,
    ExamEvent,
    ExamEvidenceFrame,
    ContestActivity,
    ExamAnswer,
)
from django.db.models import Sum
from .permissions import can_list_contest_problems, can_manage_contest, get_contest_permissions, get_contest_scope_role
from .services.attendance import build_attendance_status
from .services.audience import selected_ids, validate_audience
from .services.objective_answer import objective_answer_error
from .services.open_answer_document import validate_open_answer_document
from .services.question_context import question_prompt_with_context
from .services.question_edit_lock import has_exam_attempts
from .services.participation import get_contest_classroom, is_contest_candidate, roster_user_ids
from apps.users.serializers import EmbeddedUserSerializer

LEGACY_CONTEST_ACCESS_FIELDS = {"requires_password", "password"}
MAX_SUBJECTIVE_ANSWER_TEXT_BYTES = 32 * 1024


# ============================================================================
# Contest Serializers (Updated for new MVP flow)
# ============================================================================

class ContestListSerializer(serializers.ModelSerializer):
    """
    Serializer for contest list view.
    Returns minimal information for listing contests.
    """
    owner_username = serializers.CharField(source='owner.username', read_only=True, default='')
    participant_count = serializers.SerializerMethodField()
    attendance_status = serializers.SerializerMethodField()
    bound_classroom_id = serializers.SerializerMethodField()
    
    class Meta:
        model = Contest
        fields = [
            'id',
            'name',
            'description',
            'contest_type',
            'bound_classroom_id',
            'start_time',
            'end_time',
            'individual_duration_minutes',
            'status',
            'seating_enabled',
            'attendance_check_enabled', 'attendance_proctor_only', 'attendance_patrol',
            'attendance_photo_policy',
            'owner_username',
            'participant_count',
            'attendance_status',
            'created_at',
        ]
    
    def get_participant_count(self, obj):
        """Roster size: student members plus anyone who actually sat it."""
        return len(roster_user_ids(obj))

    def get_bound_classroom_id(self, obj) -> str | None:
        # A contest has at most one binding; the list queryset prefetches it.
        return next((str(b.classroom.uuid) for b in obj.classroom_bindings.all()), None)

    def get_attendance_status(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return build_attendance_status(obj, None)
        participant = obj.registrations.filter(user=user).first()
        return build_attendance_status(obj, participant)


class ContestDetailSerializer(serializers.ModelSerializer):
    """
    Serializer for contest detail view.
    Includes role-based permissions and full contest information.
    """
    owner_username = serializers.CharField(source='owner.username', read_only=True, default='')
    current_user_role = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    has_joined = serializers.SerializerMethodField()
    can_participate = serializers.SerializerMethodField()
    has_started = serializers.SerializerMethodField()
    started_at = serializers.SerializerMethodField()
    server_now = serializers.SerializerMethodField()
    deadline_at = serializers.SerializerMethodField()
    retake_id = serializers.SerializerMethodField()
    practice_attempt_id = serializers.SerializerMethodField()

    left_at = serializers.SerializerMethodField()
    locked_at = serializers.SerializerMethodField()
    lock_reason = serializers.SerializerMethodField()
    submit_reason = serializers.SerializerMethodField()
    exam_status = serializers.SerializerMethodField()
    problems = serializers.SerializerMethodField()
    participant_count = serializers.SerializerMethodField()
    assigned_student_ids = serializers.SerializerMethodField()
    bound_classroom_id = serializers.SerializerMethodField()
    bound_classroom_name = serializers.SerializerMethodField()
    bound_classroom_icon = serializers.SerializerMethodField()
    exam_questions_count = serializers.SerializerMethodField()
    has_exam_attempts = serializers.SerializerMethodField()
    scoreboard_visible_during_contest = serializers.SerializerMethodField()

    # SSoT computed flags — frontend should consume these instead of deriving from examStatus
    is_exam_monitored = serializers.SerializerMethodField()
    requires_fullscreen = serializers.SerializerMethodField()
    can_submit_exam = serializers.SerializerMethodField()
    attendance_status = serializers.SerializerMethodField()

    instruction_translation = serializers.SerializerMethodField()

    def get_instruction_translation(self, obj):
        from .services.question_translations import instruction_data
        return instruction_data(obj)

    rule = serializers.CharField(source='rules', read_only=True)

    class Meta:
        model = Contest
        fields = [
            'id',
            'name',
            'description',
            'rules',
            'rule',
            'instruction_translation',
            'schedule_revision',
            'start_time',
            'end_time',
            'individual_duration_minutes',
            'status',
            'seating_enabled',
            'attendance_check_enabled', 'attendance_proctor_only', 'attendance_patrol',
            'attendance_photo_policy',
            'contest_type',
            'cheat_detection_enabled',
            'webcam_required',
            'scoreboard_visible_during_contest',
            'owner_username',
            'created_at',
            'updated_at',
            # Computed fields
            'current_user_role',
            'permissions',
            'has_joined',
            'can_participate',
            'has_started',
            'started_at',
            'deadline_at',
            'retake_id', 'practice_attempt_id',
            'server_now',
            'left_at',
            'locked_at',
            'lock_reason',
            'submit_reason',
            'exam_status',
            'problems',
            'allow_multiple_joins',
            'expand_question_numbers',
            'participant_count',
            'bound_classroom_id', 'bound_classroom_name', 'bound_classroom_icon', 'assigned_student_ids',
            'results_published', 'automatic_results',
            'exam_questions_count',
            'has_exam_attempts',
            'attendance_status',
            'is_exam_monitored',
            'requires_fullscreen',
            'can_submit_exam',
        ]

    @extend_schema_field(serializers.DateTimeField())
    def get_server_now(self, obj):
        return timezone.now()

    @extend_schema_field(serializers.UUIDField(allow_null=True))
    def get_practice_attempt_id(self, obj):
        from .services.participant_state import can_grant_retake, practice_retake_enabled

        registration = self._get_current_registration(obj)
        if (registration and registration.exam_status == "submitted"
                and practice_retake_enabled(obj) and can_grant_retake(obj, registration)):
            return str(registration.integrity_attempt_id)
        return None

    def get_retake_id(self, obj):
        # Stable across reconnects and ordinary reopens. Existing drafts keep their original keys.
        if obj.individual_duration_minutes:
            registration = self._get_current_registration(obj)
            if registration and registration.pk:
                return registration.retakes.order_by("-granted_at").values_list("attempt_id", flat=True).first()
        return None

    @extend_schema_field(serializers.DateTimeField(allow_null=True))
    def get_deadline_at(self, obj):
        started = self.get_started_at(obj)
        return obj.candidate_deadline(started) if started and obj.individual_duration_minutes else None

    def _get_request_user(self):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None
        return user

    def get_has_exam_attempts(self, obj):
        return has_exam_attempts(obj)

    def _get_current_registration(self, obj):
        user = self._get_request_user()
        if user is None:
            return None

        cache = self.context.setdefault('_contest_registration_cache', {})
        cache_key = (obj.pk, user.pk)
        if cache_key not in cache:
            cache[cache_key] = obj.registrations.filter(user=user).first()
        return cache[cache_key]

    def get_lock_reason(self, obj):
        """Get lock reason for current user."""
        registration = self._get_current_registration(obj)
        return registration.lock_reason if registration else None

    def get_locked_at(self, obj):
        """Get locked_at timestamp for current user."""
        registration = self._get_current_registration(obj)
        return registration.locked_at if registration else None

    def get_exam_status(self, obj):
        """Exam status for the current user.

        A candidate without an attempt record reads as ``not_started``, so no
        client ever has to tell "no row" apart from "row not started yet".
        """
        registration = self._get_current_registration(obj)
        if registration is not None:
            return registration.exam_status
        return ExamStatus.NOT_STARTED if self.get_can_participate(obj) else None

    def get_submit_reason(self, obj):
        """Get submit reason for current user."""
        registration = self._get_current_registration(obj)
        return registration.submit_reason if registration else None

    def get_current_user_role(self, obj):
        """Get user's role in this contest."""
        user = self._get_request_user()
        if user is None:
            return 'anonymous'
        return get_contest_scope_role(user, obj)
    
    def get_scoreboard_visible_during_contest(self, obj) -> bool:
        return not obj.individual_duration_minutes and obj.scoreboard_visible_during_contest

    def get_permissions(self, obj):
        """Get all permissions for current user."""
        user = self._get_request_user()
        if user is None:
            return get_contest_permissions(None, obj)
        return get_contest_permissions(user, obj)
    
    def get_has_joined(self, obj):
        """Whether the current user has an attempt record (checked in or started)."""
        return self._get_current_registration(obj) is not None

    def get_can_participate(self, obj):
        """Whether the current user may take this contest at all.

        Eligibility follows classroom membership and exam assignment. It does not require an attempt
        record -- that is created by the user's first check-in or start.
        """
        user = self._get_request_user()
        cache = self.context.setdefault('_contest_candidate_cache', {})
        cache_key = (obj.pk, getattr(user, 'pk', None))
        if cache_key not in cache:
            cache[cache_key] = is_contest_candidate(user, obj)
        return cache[cache_key]
    
    def get_has_started(self, obj):
        """Check if current user has started the exam."""
        registration = self._get_current_registration(obj)
        return bool(registration and registration.started_at)

    def get_started_at(self, obj):
        """Get start time for current user."""
        registration = self._get_current_registration(obj)
        return registration.started_at if registration else None

    def get_left_at(self, obj):
        """Get left time for current user."""
        registration = self._get_current_registration(obj)
        return registration.left_at if registration else None

    def get_participant_count(self, obj):
        """Roster size: student members plus anyone who actually sat it."""
        return len(roster_user_ids(obj))

    def get_assigned_student_ids(self, obj) -> list[int] | None:
        if not obj.restrict_students or not self.get_permissions(obj)["can_edit_contest"]:
            return None
        return selected_ids(obj)

    def _bound_classroom(self, obj):
        cache = self.context.setdefault('_contest_classroom_cache', {})
        if obj.pk not in cache:
            cache[obj.pk] = get_contest_classroom(obj)
        return cache[obj.pk]

    def get_bound_classroom_id(self, obj) -> str | None:
        classroom = self._bound_classroom(obj)
        return str(classroom.uuid) if classroom else None

    def get_bound_classroom_icon(self, obj) -> str | None:
        classroom = self._bound_classroom(obj)
        return classroom.icon if classroom and classroom.icon else None

    def get_bound_classroom_name(self, obj) -> str | None:
        classroom = self._bound_classroom(obj)
        return classroom.name if classroom else None

    def get_exam_questions_count(self, obj):
        """紙筆題數量"""
        return obj.exam_questions.count()

    # -- SSoT computed flags --
    MONITORED_STATUSES = {"in_progress", "paused", "locked"}
    SUBMITTABLE_STATUSES = {"in_progress", "paused", "locked"}
    FULLSCREEN_STATUSES = {"in_progress", "locked"}

    def get_is_exam_monitored(self, obj):
        if not obj.cheat_detection_enabled:
            return False
        reg = self._get_current_registration(obj)
        return bool(reg and reg.exam_status in self.MONITORED_STATUSES)

    def get_requires_fullscreen(self, obj):
        if not obj.cheat_detection_enabled:
            return False
        reg = self._get_current_registration(obj)
        return bool(reg and reg.exam_status in self.FULLSCREEN_STATUSES)

    def get_can_submit_exam(self, obj):
        reg = self._get_current_registration(obj)
        return bool(reg and reg.exam_status in self.SUBMITTABLE_STATUSES)

    def get_attendance_status(self, obj):
        return build_attendance_status(obj, self._get_current_registration(obj))

    def get_problems(self, obj):
        from apps.question_bank.models import QuestionAsset

        if not can_list_contest_problems(self._get_request_user(), obj, self._get_current_registration(obj)):
            return []
        bindings = (
            obj.question_bindings.filter(binding_type=QuestionAsset.AssetType.CODING)
            .select_related('coding_problem', 'question_asset')
            .order_by('order')
        )
        return ContestProblemSerializer(
            bindings, many=True, context={**self.context, 'contest': obj}
        ).data


class ScheduleConflict(APIException):
    status_code = 409
    default_detail = "The exam schedule has changed. Reload before saving."
    default_code = "schedule_conflict"


class ContestCreateUpdateSerializer(serializers.ModelSerializer):
    """
    Serializer for creating and updating contests.
    Minimal fields for creation, can be updated later.
    """
    assigned_student_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=9223372036854775807),
        required=False, allow_null=True, write_only=True,
    )

    expected_assigned_student_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=9223372036854775807),
        required=False, allow_null=True, write_only=True,
    )

    def update(self, instance, validated_data):
        validated_data.pop("expected_assigned_student_ids", None)
        ids = validated_data.pop("assigned_student_ids", serializers.empty)
        if ids is not serializers.empty:
            instance.restrict_students = ids is not None
        instance = super().update(instance, validated_data)
        if ids is not serializers.empty:
            instance.assigned_students.set(ids or [])
        return instance

    expected_schedule_revision = serializers.IntegerField(min_value=1, required=False, write_only=True)

    def validate_expected_schedule_revision(self, value):
        if self.instance is None:
            raise serializers.ValidationError("A schedule revision is only valid for updates.")
        return value

    class Meta:
        model = Contest
        fields = [
            'id',
            'name',
            'description',
            'rules',
            'start_time',
            'end_time',
            'individual_duration_minutes',
            'seating_enabled',
            'attendance_check_enabled', 'attendance_proctor_only', 'attendance_patrol',
            'attendance_photo_policy',
            'contest_type',
            'cheat_detection_enabled',
            'webcam_required',
            'scoreboard_visible_during_contest',
            'allow_multiple_joins',
            'expand_question_numbers',
            'status',
            'results_published',
            'schedule_revision',
            'expected_schedule_revision', 'assigned_student_ids', 'expected_assigned_student_ids',
        ]
        read_only_fields = ['id', 'schedule_revision']

    def to_internal_value(self, data):
        legacy_errors = {
            field: "Contest password access was removed. Use attendance_check_enabled."
            for field in LEGACY_CONTEST_ACCESS_FIELDS
            if field in data
        }
        if legacy_errors:
            raise serializers.ValidationError(legacy_errors)
        return super().to_internal_value(data)
    
    def validate(self, data):
        """Validate contest data."""
        # Checked both on receipt and against the locked row in perform_update.
        expected = data.get("expected_schedule_revision")
        if expected is not None and expected != self.instance.schedule_revision:
            raise ScheduleConflict()
        status_in_data = 'status' in data
        target_status = data.get('status') if status_in_data else (self.instance.status if self.instance else None)

        from .services.exam_validation import validate_individual_schedule
        validate_individual_schedule(data, self.instance)
        validate_audience(self.instance, data)
        if data.get("attendance_check_enabled") is False:
            data["attendance_patrol"] = False
        elif data.get("attendance_patrol", getattr(self.instance, "attendance_patrol", False)):
            data["attendance_check_enabled"] = True
            data["attendance_proctor_only"] = True

        has_start_time = 'start_time' in data
        has_end_time = 'end_time' in data
        start_time = data.get('start_time') if has_start_time else (self.instance.start_time if self.instance else None)
        end_time = data.get('end_time') if has_end_time else (self.instance.end_time if self.instance else None)

        if start_time and end_time and start_time >= end_time:
            raise serializers.ValidationError({
                'end_time': 'End time must be after start time.'
            })

        if target_status == 'published':
            if not start_time:
                raise serializers.ValidationError({
                    'start_time': 'Start time is required before publishing.'
                })
            if not end_time:
                raise serializers.ValidationError({
                    'end_time': 'End time is required before publishing.'
                })
            if end_time <= start_time:
                raise serializers.ValidationError({
                    'end_time': 'End time must be after start time.'
                })

        # Old clients may echo the current flag. Never let a stale write undo automatic publication.
        if (data.get("contest_type", getattr(self.instance, "contest_type", "coding")) == "coding"
                and not getattr(self.instance, "legacy_manual_results", False)):
            if ("results_published" in data and target_status != "draft"
                    and data["results_published"] != getattr(self.instance, "results_published", False)):
                raise serializers.ValidationError({"results_published": "Coding results are automatic."})
            data.pop("results_published", None)

        if target_status == 'draft':
            data['results_published'] = False
        
        return data


# ============================================================================
# Contest Problem Serializers
# ============================================================================

class ContestProblemSerializer(serializers.ModelSerializer):
    """
    Serializer for coding problems within a contest.
    Reads from ContestQuestionBinding. The ``id`` field is the binding UUID.
    """
    from apps.question_bank.models import ContestQuestionBinding

    problem_id = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    difficulty = serializers.SerializerMethodField()
    label = serializers.CharField(read_only=True)
    score = serializers.SerializerMethodField()
    max_score = serializers.SerializerMethodField()
    source_bank = serializers.SerializerMethodField()
    source_question_id = serializers.UUIDField(read_only=True)
    source_mode = serializers.CharField(read_only=True)
    user_status = serializers.SerializerMethodField()
    user_score = serializers.SerializerMethodField()
    submission_count = serializers.SerializerMethodField()
    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.SerializerMethodField()
    in_question_bank = serializers.SerializerMethodField()

    class Meta:
        from apps.question_bank.models import ContestQuestionBinding
        model = ContestQuestionBinding
        fields = [
            'id',
            'problem_id',
            'title',
            'label',
            'order',
            'score',
            'max_score',
            'source_bank',
            'source_question_id',
            'source_mode',
            'question_asset_id',
            'binding_id',
            'difficulty',
            'user_status',
            'user_score',
            'submission_count',
            'in_question_bank',
        ]

    @extend_schema_field(serializers.UUIDField(allow_null=True))
    def get_problem_id(self, obj):
        if obj.coding_problem_id:
            return str(obj.coding_problem_id)
        return str(obj.question_asset_id) if obj.question_asset_id else None

    @extend_schema_field(serializers.CharField())
    def get_title(self, obj):
        if obj.question_asset_id:
            try:
                return obj.question_asset.title
            except Exception:
                pass
        if obj.coding_problem_id:
            try:
                return obj.coding_problem.question_asset.title if obj.coding_problem.question_asset_id else None
            except Exception:
                pass
        return None

    @extend_schema_field(serializers.CharField())
    def get_difficulty(self, obj):
        if obj.question_asset_id:
            try:
                return (obj.question_asset.payload or {}).get("difficulty", "medium")
            except Exception:
                pass
        if obj.coding_problem_id:
            try:
                return (obj.coding_problem.question_asset.payload or {}).get("difficulty", "medium") if obj.coding_problem.question_asset_id else "medium"
            except Exception:
                pass
        return "medium"

    def _submission_summary(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated or not obj.coding_problem_id:
            return {'count': 0, 'score': None, 'accepted': 0}
        if not hasattr(self, '_submission_summaries'):
            self._submission_summaries = {}
        key = (obj.contest_id, request.user.pk)
        if key not in self._submission_summaries:
            from apps.submissions.models import Submission
            from django.db.models import Count, Max, Q, OuterRef, Subquery

            contest = self.context.get('contest') or obj.contest
            records = Submission.objects
            if request.GET.get("rehearsal") == "1" and can_manage_contest(request.user, contest):
                records = Submission.all_records.filter(is_rehearsal=True)
            mine = records.filter(contest_id=obj.contest_id, user=request.user)
            rows = mine.values('problem_id').annotate(
                count=Count('id'), score=Max('score'),
                accepted=Count('id', filter=Q(status='AC')),
                latest_status=Subquery(mine.filter(
                    problem_id=OuterRef('problem_id'),
                ).order_by('-created_at', '-id').values('status')[:1]),
            )
            if contest.individual_duration_minutes:
                rows = rows.annotate(
                    unfinished=Count('id', filter=Q(status__in=Submission.UNFINISHED_STATUSES))
                )
            self._submission_summaries[key] = {row['problem_id']: row for row in rows}
        return self._submission_summaries[key].get(
            obj.coding_problem_id, {'count': 0, 'score': 0, 'accepted': 0}
        )

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_user_status(self, obj):
        summary = self._submission_summary(obj)
        if summary.get('unfinished'):
            return 'judging'
        if summary['accepted']:
            return 'AC'
        return summary.get('latest_status') if summary['count'] else None

    @extend_schema_field(serializers.FloatField(allow_null=True))
    def get_user_score(self, obj):
        summary = self._submission_summary(obj)
        if summary.get('unfinished'):
            return None
        score = summary['score']
        return float(score) if score is not None else None

    @extend_schema_field(serializers.IntegerField())
    def get_submission_count(self, obj):
        return self._submission_summary(obj)['count']

    @extend_schema_field(serializers.IntegerField())
    def get_score(self, obj):
        return obj.score

    @extend_schema_field(serializers.IntegerField())
    def get_max_score(self, obj):
        return obj.score

    @extend_schema_field(inline_serializer(
        name="SourceBankInfo",
        fields={
            "id": serializers.CharField(),
            "name": serializers.CharField(),
        },
        allow_null=True,
    ))
    def get_source_bank(self, obj):
        if not obj.source_bank_id:
            return None
        return {
            'id': str(obj.source_bank_id),
            'name': obj.source_bank_name or '',
        }

    @extend_schema_field(serializers.CharField())
    def get_binding_id(self, obj):
        return str(obj.id)

    @extend_schema_field(serializers.BooleanField())
    def get_in_question_bank(self, obj):
        # Prefer the annotated value (O(1)) over a per-row query.
        if hasattr(obj, '_in_question_bank'):
            return obj._in_question_bank
        if not obj.question_asset_id:
            return False
        from apps.question_bank.models import QuestionBankMembership
        return QuestionBankMembership.objects.filter(
            question_asset_id=obj.question_asset_id,
        ).exists()



# ============================================================================
# Exam Question Serializers
# ============================================================================

class ExamQuestionTranslationMixin:
    """Adds the question's source language and its current translations."""

    def to_representation(self, instance):
        from .services.question_translations import paper_fields, translation_data

        data = super().to_representation(instance)
        if "binding_id" not in data:
            return data
        binding = getattr(instance, "question_binding", None)
        data.update(translation_data(binding, paper_fields(instance)))
        return data


class ExamQuestionStudentSerializer(ExamQuestionTranslationMixin, serializers.ModelSerializer):
    """
    Read-only serializer for students — hides correct_answer.
    """

    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.UUIDField(source='question_binding.id', read_only=True, allow_null=True)
    group_id = serializers.UUIDField(source='group.id', read_only=True, allow_null=True)
    expand_question_numbers = serializers.BooleanField(source='contest.expand_question_numbers', read_only=True, default=False)

    class Meta:
        model = ExamQuestion
        fields = [
            'id',
            'contest',
            'question_type',
            'prompt',
            'options',
            'score',
            'score_policy',
            'score_policy_config',
            'order',
            'group_id',
            'expand_question_numbers',
            'order_in_group',
            'answer_format',
            'question_asset_id',
            'binding_id',
        ]
        read_only_fields = fields


class ExamQuestionSerializer(ExamQuestionTranslationMixin, serializers.ModelSerializer):
    """
    Serializer for paper-style exam questions (admin/teacher).
    """
    grading_prompt = serializers.SerializerMethodField()
    source_bank = serializers.SerializerMethodField()
    source_question_id = serializers.UUIDField(read_only=True)
    source_mode = serializers.CharField(read_only=True)
    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.UUIDField(source='question_binding.id', read_only=True, allow_null=True)
    group_id = serializers.UUIDField(required=False, allow_null=True)
    expand_question_numbers = serializers.BooleanField(source='contest.expand_question_numbers', read_only=True, default=False)
    effective_max_score = serializers.SerializerMethodField()
    existing_grades_action = serializers.ChoiceField(
        choices=("regrade", "keep", "mark_pending"),
        required=False,
        write_only=True,
    )

    class Meta:
        model = ExamQuestion
        fields = [
            'id',
            'contest',
            'question_type',
            'prompt',
            'grading_prompt',
            'options',
            'correct_answer',
            'reference_answer_document',
            'explanation',
            'explanation_document',
            'score',
            'score_policy',
            'score_policy_config',
            'effective_max_score',
            'existing_grades_action',
            'order',
            'group_id',
            'expand_question_numbers',
            'order_in_group',
            'answer_format',
            'source_bank',
            'source_question_id',
            'source_mode',
            'question_asset_id',
            'binding_id',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['contest', 'created_at', 'updated_at']

    def get_grading_prompt(self, obj) -> str:
        return question_prompt_with_context(obj)

    def get_effective_max_score(self, obj):
        """Post-redistribution effective max score for this question."""
        effective_map = self.context.get('effective_max_scores')
        if effective_map and obj.id in effective_map:
            return round(effective_map[obj.id], 2)
        return float(obj.score)

    def get_source_bank(self, obj):
        if not obj.source_bank_id:
            return None
        return {
            'id': str(obj.source_bank_id),
            'name': obj.source_bank_name or '',
        }

    def validate_options(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('options must be an array')
        if not all(isinstance(item, str) and item.strip() for item in value):
            raise serializers.ValidationError('options must contain non-empty strings')
        return [item.strip() for item in value]

    def validate_score(self, value):
        if value <= 0:
            raise serializers.ValidationError('score must be greater than 0')
        return value

    def validate_answer_format(self, value):
        if value not in ExamQuestionAnswerFormat.values:
            raise serializers.ValidationError('invalid answer_format')
        return value

    def validate_reference_answer_document(self, value):
        if value is None:
            return None
        return validate_open_answer_document(value)

    def validate_explanation_document(self, value):
        if value is None:
            return None
        return validate_open_answer_document(value)

    def validate(self, attrs):
        question_type = attrs.get('question_type') or getattr(self.instance, 'question_type', None)
        options = attrs.get('options')
        correct_answer = attrs.get('correct_answer')
        group_id = attrs.get('group_id') if 'group_id' in attrs else getattr(self.instance, 'group_id', None)
        contest = self.context.get('contest') or getattr(self.instance, 'contest', None)
        answer_format = attrs.get('answer_format') or getattr(
            self.instance,
            'answer_format',
            ExamQuestionAnswerFormat.PLAIN_TEXT,
        )

        if group_id is not None and contest is not None:
            if not ExamQuestionGroup.objects.filter(id=group_id, contest=contest).exists():
                raise serializers.ValidationError({'group_id': 'group must belong to this contest'})

        if question_type in {ExamQuestionType.SINGLE_CHOICE, ExamQuestionType.MULTIPLE_CHOICE}:
            merged_options = options if options is not None else getattr(self.instance, 'options', [])
            if len(merged_options) < 2:
                raise serializers.ValidationError({'options': 'choice questions require at least 2 options'})

        if question_type == ExamQuestionType.TRUE_FALSE:
            merged_options = options if options is not None else getattr(self.instance, 'options', [])
            if merged_options and len(merged_options) != 2:
                raise serializers.ValidationError({'options': 'true_false should have exactly 2 options when provided'})

        if question_type in {ExamQuestionType.ESSAY, ExamQuestionType.SHORT_ANSWER} and options is not None and len(options) > 0:
            raise serializers.ValidationError({'options': f'{question_type} question should not define options'})

        if (
            answer_format == ExamQuestionAnswerFormat.OPEN_DOCUMENT
            and question_type not in {ExamQuestionType.ESSAY, ExamQuestionType.SHORT_ANSWER}
        ):
            raise serializers.ValidationError({
                'answer_format': 'open_document is only supported for subjective questions'
            })

        if question_type in {ExamQuestionType.TRUE_FALSE, ExamQuestionType.SINGLE_CHOICE, ExamQuestionType.MULTIPLE_CHOICE}:
            merged_answer = correct_answer if 'correct_answer' in attrs else getattr(self.instance, 'correct_answer', None)

            # The answer may stay unset (None) while drafting; publishing warns about it.
            # Only re-check the format when this write touches it, so legacy rows
            # can still change unrelated fields such as score or score_policy.
            if merged_answer is not None and attrs.keys() & {'question_type', 'options', 'correct_answer'}:
                merged_options = options if options is not None else getattr(self.instance, 'options', [])
                error = objective_answer_error(question_type, merged_options, merged_answer)
                if error:
                    raise serializers.ValidationError({'correct_answer': error})

        return attrs


class ExamQuestionGroupSerializer(serializers.ModelSerializer):
    """Serializer for contest-local question groups."""

    total_score = serializers.SerializerMethodField()

    class Meta:
        model = ExamQuestionGroup
        fields = [
            'id',
            'title',
            'shared_stem_markdown',
            'order',
            'total_score',
        ]
        read_only_fields = ['id', 'total_score']

    def get_total_score(self, obj):
        if hasattr(obj, 'total_score_annotated') and obj.total_score_annotated is not None:
            return obj.total_score_annotated
        from .models import ExamQuestionScorePolicy
        return obj.questions.exclude(
            score_policy=ExamQuestionScorePolicy.EXCLUDED
        ).aggregate(total=Sum('score'))['total'] or 0


# ============================================================================
# Exam Event Serializers (New)
# ============================================================================

class ExamEventSerializer(serializers.ModelSerializer):
    """
    Serializer for exam events.
    """
    user_username = serializers.CharField(source='user.username', read_only=True)
    evidence_status = serializers.SerializerMethodField()
    evidence_sources = serializers.SerializerMethodField()
    occurred_at = serializers.SerializerMethodField()
    priority = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    penalized = serializers.SerializerMethodField()

    def _evidence_summary(self, obj):
        from apps.contests.services.integrity_evidence import evidence_status_for_event

        lookup = self.context.get("evidence_status_by_event")
        if type(lookup) is dict and obj.id in lookup:
            return lookup[obj.id]
        if not hasattr(obj, "_integrity_evidence_summary"):
            obj._integrity_evidence_summary = evidence_status_for_event(obj)
        return obj._integrity_evidence_summary

    def get_evidence_status(self, obj):
        return self._evidence_summary(obj)["evidence_status"]

    def get_evidence_sources(self, obj):
        return self._evidence_summary(obj)["evidence_sources"]

    def get_occurred_at(self, obj):
        return projection.event_occurred_at(obj)

    def get_priority(self, obj):
        return projection.event_priority(obj)

    def get_category(self, obj):
        return projection.priority_category(projection.event_priority(obj))

    def get_penalized(self, obj):
        return projection.event_penalized(obj)

    class Meta:
        model = ExamEvent
        fields = [
            'id',
            'contest',
            'user',
            'user_username',
            'event_type',
            'incident_id',
            'client_occurred_at_ms',
            'occurred_at',
            'metadata',
            'evidence_status',
            'evidence_sources',
            'priority',
            'category',
            'penalized',
            'created_at',
        ]
        read_only_fields = ['created_at', 'user_username']


class EvidenceUploadIntentFrameSerializer(serializers.Serializer):
    client_captured_at_ms = serializers.IntegerField(min_value=0)
    seq = serializers.IntegerField(min_value=1)


class EvidenceUploadIntentSerializer(serializers.Serializer):
    event_id = serializers.IntegerField(min_value=1)
    evidence_cluster_id = serializers.CharField(required=False, allow_blank=True, max_length=64)
    source_module = serializers.ChoiceField(choices=ExamEvidenceFrame.SourceModule.choices)
    evidence_mode = serializers.ChoiceField(
        choices=ExamEvidenceFrame.EvidenceMode.choices,
        default=ExamEvidenceFrame.EvidenceMode.ANCHOR_WINDOW,
    )
    upload_session_id = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Za-z0-9_-]+$",
    )
    frames = EvidenceUploadIntentFrameSerializer(many=True, allow_empty=True, max_length=30)
    unavailable_reason = serializers.CharField(required=False, allow_blank=True, max_length=160)


class EvidenceUploadConfirmItemSerializer(serializers.Serializer):
    evidence_frame_id = serializers.IntegerField(min_value=1)
    object_key = serializers.CharField()
    byte_size = serializers.IntegerField(required=False, min_value=0)
    sha256 = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Fa-f0-9]{64}$|^$",
    )


class EvidenceUploadConfirmSerializer(serializers.Serializer):
    event_id = serializers.IntegerField(required=False, min_value=1)
    upload_session_id = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Za-z0-9_-]+$",
    )
    frames = EvidenceUploadConfirmItemSerializer(many=True, allow_empty=False, max_length=30)


class ContestActivitySerializer(serializers.ModelSerializer):
    """Serializer for contest activities."""
    username = serializers.CharField(source='user.username', read_only=True)
    
    class Meta:
        model = ContestActivity
        fields = ['id', 'user', 'username', 'action_type', 'details', 'created_at']
        read_only_fields = ['id', 'user', 'created_at']


# ============================================================================
# Registration Serializers
# ============================================================================


class ContestParticipantSerializer(serializers.ModelSerializer):
    """
    Serializer for contest participants (for standings/scoreboard).
    """
    user = EmbeddedUserSerializer(read_only=True)
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    display_name = serializers.SerializerMethodField()
    account_role = serializers.CharField(source='user.role', read_only=True)
    auth_provider = serializers.CharField(source='user.auth_provider', read_only=True)
    total_score = serializers.SerializerMethodField()
    connection_status = serializers.SerializerMethodField()
    last_checkpoint_at = serializers.SerializerMethodField()
    live_monitoring_online = serializers.SerializerMethodField()
    check_out_state = serializers.CharField(read_only=True)
    has_patrol_record = serializers.BooleanField(read_only=True, default=False)
    patrol_event_id = serializers.CharField(read_only=True, allow_null=True)
    check_in_state = serializers.CharField(read_only=True)
    live_monitoring_sources = serializers.SerializerMethodField()
    live_monitoring_status = serializers.SerializerMethodField()
    
    class Meta:
        model = ContestParticipant
        fields = [
            'user_id', 'username', 'user', 'total_score',
            'joined_at', 'exam_status', 'patrol_event_id', 'has_patrol_record', 'check_in_state', 'check_out_state',
            'lock_reason', 'violation_count', 'submit_reason',
            'display_name', 'account_role', 'auth_provider',
            'connection_status', 'last_checkpoint_at', 'live_monitoring_online', 'live_monitoring_sources',
            'live_monitoring_status',
        ]

    def _get_last_checkpoint(self, obj):
        if hasattr(obj, '_last_checkpoint_cached'):
            return obj._last_checkpoint_cached
        from apps.contests.services.integrity_presence import get_last_checkpoint

        obj._last_checkpoint_cached = get_last_checkpoint(obj.contest_id, obj.user_id)
        return obj._last_checkpoint_cached

    def _get_live_snapshot(self):
        snapshot = self.context.get('live_monitoring_snapshot')
        return snapshot if isinstance(snapshot, dict) else None

    def _get_live_target(self, obj):
        from apps.contests.services.live_monitoring_presence import target_for_user

        return target_for_user(self._get_live_snapshot(), obj.user_id)

    def _get_live_status(self):
        from apps.contests.services.live_monitoring_presence import live_monitoring_status

        return live_monitoring_status(self._get_live_snapshot())

    def get_connection_status(self, obj):
        if self.get_live_monitoring_online(obj):
            return 'live'
        if self._get_last_checkpoint(obj):
            return 'online'
        return 'offline'

    def get_last_checkpoint_at(self, obj):
        return self._get_last_checkpoint(obj)

    def get_live_monitoring_online(self, obj):
        target = self._get_live_target(obj)
        return self._get_live_status() == 'available' and bool(
            target and target.get('sources')
        )

    def get_live_monitoring_sources(self, obj):
        if self._get_live_status() != 'available':
            return []
        target = self._get_live_target(obj)
        if not isinstance(target, dict) or not isinstance(target.get('sources'), list):
            return []
        return [
            source for source in target['sources']
            if source in ('screen_share', 'webcam')
        ]

    def get_live_monitoring_status(self, obj):
        return self._get_live_status()

    @staticmethod
    def _score_to_float(value):
        return float(value or 0)

    def get_total_score(self, obj):
        """計算參賽者的實際總分。
        優先使用 ViewSet 注入的 total_score_annotated 以避免 N+1。
        """
        if hasattr(obj, 'total_score_annotated'):
            return self._score_to_float(obj.total_score_annotated)

        # Fallback (Slow path)
        if obj.contest.contest_type == 'paper_exam':
            if obj.pk is None:
                return 0.0
            from .services.exam_scoring import ExamScoringService
            return ExamScoringService(obj.contest).get_participant_totals([obj.pk])[obj.pk]

        from apps.submissions.models import Submission
        from django.db.models import Max
        from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

        # Coding contest: best submission score per problem
        bindings = ContestQuestionBinding.objects.filter(
            contest=obj.contest,
            binding_type=QuestionAsset.AssetType.CODING,
        ).select_related('coding_problem')
        total = 0

        for binding in bindings:
            if not binding.coding_problem_id:
                continue
            best_submission = Submission.objects.filter(
                contest=obj.contest,
                problem=binding.coding_problem,
                user=obj.user,
            ).aggregate(max_score=Max('score'))

            if best_submission['max_score']:
                total += best_submission['max_score']

        return total

    def get_display_name(self, obj):
        profile = getattr(obj.user, 'profile', None)
        return getattr(profile, 'display_name', '') or ""

# ============================================================================
# Exam Answer Serializers
# ============================================================================


class ExamAnswerSerializer(serializers.ModelSerializer):
    """Read serializer for exam answers (student view)."""
    question_id = serializers.UUIDField(source='question.id', read_only=True)

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'answer',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ExamAnswerDetailSerializer(serializers.ModelSerializer):
    """Read serializer with grading info (for results / TA view)."""
    question_id = serializers.UUIDField(source='question.id', read_only=True)
    question_prompt = serializers.SerializerMethodField()
    question_type = serializers.SerializerMethodField()
    question_explanation = serializers.SerializerMethodField()
    max_score = serializers.SerializerMethodField()
    question_options = serializers.SerializerMethodField()
    graded_by_username = serializers.CharField(
        source='graded_by.username', read_only=True, default=None
    )
    participant_user_id = serializers.SerializerMethodField()
    participant_username = serializers.SerializerMethodField()
    participant_display_name = serializers.SerializerMethodField()

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'question_prompt', 'question_type',
            'question_options', 'question_explanation', 'max_score',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at',
            'participant_user_id', 'participant_username', 'participant_display_name',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields

    def get_question_prompt(self, obj):
        return question_prompt_with_context(obj.question)

    def get_question_type(self, obj):
        return obj.question.question_type

    def get_question_explanation(self, obj):
        return obj.question.explanation

    def get_max_score(self, obj):
        return obj.question.score

    def get_question_options(self, obj):
        return obj.question.options

    def get_participant_user_id(self, obj):
        return obj.participant.user_id

    def get_participant_username(self, obj):
        return obj.participant.user.username

    def get_participant_display_name(self, obj):
        profile = getattr(obj.participant.user, 'profile', None)
        return getattr(profile, 'display_name', '') or ""


class ExamResultSerializer(ExamAnswerDetailSerializer):
    """A student's own published result row: their answer and its grading.

    No explanation or answer key, and no participant fields (it is always the
    requester's own row).
    """

    class Meta(ExamAnswerDetailSerializer.Meta):
        fields = [
            'id', 'question_id', 'question_prompt', 'question_type', 'max_score',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ExamAnswerGradingSerializer(ExamAnswerDetailSerializer):
    """Slim serializer for grading screens.

    Drops redundant per-row duplicates (question_prompt/type/options/explanation/
    max_score and participant_username/display_name). Consumers
    should join question info via GET /exam-questions/ and participant info via
    contest participants list — both are O(题数) / O(学生数) rather than
    O(answers)."""

    # This projection deliberately skips the question join. Use the stored FK.
    question_id = serializers.ReadOnlyField()
    is_ai_graded = serializers.BooleanField(read_only=True)

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'participant_user_id',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at', 'is_ai_graded',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ExamAnswerSubmitSerializer(serializers.Serializer):
    """Serializer for submitting/updating a single answer."""
    question_id = serializers.UUIDField()
    answer = serializers.JSONField()

    def validate_answer(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('answer must be a JSON object')
        text = value.get('text')
        if isinstance(text, str) and len(text.encode('utf-8')) > MAX_SUBJECTIVE_ANSWER_TEXT_BYTES:
            raise serializers.ValidationError('answer text exceeds 32 KB')
        return value


class ExamAnswerGradeSerializer(serializers.Serializer):
    """Serializer for TA grading a single answer.

    Pass the answer's question as ``question`` in the context to also reject
    scores above its maximum.
    """
    score = serializers.DecimalField(max_digits=6, decimal_places=2)
    feedback = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_score(self, value):
        if value < 0:
            raise serializers.ValidationError('score must be >= 0')
        question = self.context.get('question')
        if question is not None and value > question.score:
            raise serializers.ValidationError(f'score must be <= {question.score}, the maximum of this question')
        return value


class ContestAnnouncementSerializer(serializers.ModelSerializer):
    """
    Serializer for contest announcements.
    """
    created_by = EmbeddedUserSerializer(read_only=True)
    
    class Meta:
        model = ContestAnnouncement
        fields = ['id', 'title', 'content', 'created_by', 'created_at', 'updated_at']
