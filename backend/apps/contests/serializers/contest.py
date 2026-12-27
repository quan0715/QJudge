"""Contest listings, scheduling and configuration."""
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import APIException
from django.utils import timezone

from ..models import Contest, ExamStatus
from ..permissions import (
    can_list_contest_problems,
    get_contest_permissions,
    get_contest_scope_role,
)
from ..services.attendance import build_attendance_status
from ..services.audience import selected_ids, validate_audience
from ..services.question_edit_lock import has_exam_attempts
from ..services.participation import get_contest_classroom, is_contest_candidate, roster_user_ids
from .questions import ContestProblemSerializer


class _RosterSerializer(serializers.ModelSerializer):
    participant_count = serializers.SerializerMethodField()

    def get_participant_count(self, obj):
        """Roster size: student members plus anyone who actually sat it."""
        return len(roster_user_ids(obj))


class ContestListSerializer(_RosterSerializer):
    """
    Serializer for contest list view.
    Returns minimal information for listing contests.
    """
    owner_username = serializers.CharField(source='owner.username', read_only=True, default='')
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


class ContestDetailSerializer(_RosterSerializer):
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
        from ..services.question_translations import instruction_data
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
        from ..services.participant_state import can_grant_retake, practice_retake_enabled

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
        from apps.contests.services.exam_validation import reject_password_access

        reject_password_access(data)
        return super().to_internal_value(data)

    def validate(self, data):
        """Validate contest data."""
        # Checked both on receipt and against the locked row in perform_update.
        expected = data.get("expected_schedule_revision")
        if expected is not None and expected != self.instance.schedule_revision:
            raise ScheduleConflict()
        status_in_data = 'status' in data
        target_status = data.get('status') if status_in_data else (self.instance.status if self.instance else None)

        from ..services.exam_validation import validate_individual_schedule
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
                and not getattr(self.instance, "manual_results", False)):
            if ("results_published" in data and target_status != "draft"
                    and data["results_published"] != getattr(self.instance, "results_published", False)):
                raise serializers.ValidationError({"results_published": "Coding results are automatic."})
            data.pop("results_published", None)

        if target_status == 'draft':
            data['results_published'] = False

        return data
