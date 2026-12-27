"""ContestViewSet — main CRUD + admin operations."""
from django.utils.dateparse import parse_datetime
from django.utils import timezone
from django.core.cache import cache
from django.db import transaction
from rest_framework import viewsets, permissions, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from ..access_policy import ContestAccessPolicy
from ..models import Contest, ContestParticipant, ExamIntegrityRun
from ..serializers import (
    ContestListSerializer,
    ContestDetailSerializer,
    ContestCreateUpdateSerializer,
)
from ..permissions import IsContestOwnerOrAdmin
from ..services.participant_state import ACTIVE_EXAM_STATUSES
from ..services.email_notifications import notify_publication_changes
from ..services.anti_cheat_session import get_active_session
from ..services.integrity_presence import get_last_checkpoint
from ..services.integrity_sessions import (
    LIVE_SESSION_STATES,
    apply_webcam_setting_to_prepared_run,
    build_runtime_integrity_policy,
    ensure_webcam_can_be_required,
    prepare_integrity_session,
)
from ..services.anticheat_config import build_contest_anticheat_config
from ..services.activity_log import log_contest_activity
from ..services.audience import reconcile_seats, validate_audience
from ..services.participation import classroom_students, get_contest_classroom
from .assessment_domains import AssessmentDomainsMixin
from .attendance import AttendanceMixin
from .seating import SeatingMixin
from .contest_participants import ContestParticipantsMixin
from .contest_reports import ContestReportsMixin


ANTICHEAT_CONFIG_CACHE_TTL_SECONDS = 30


class ContestViewSet(
    ContestParticipantsMixin,
    ContestReportsMixin,
    AssessmentDomainsMixin,
    SeatingMixin,
    AttendanceMixin,
    viewsets.ModelViewSet,
):
    """
    ViewSet for contests.
    """
    queryset = Contest.objects.all()
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, ContestAccessPolicy]
    filter_backends = [
        DjangoFilterBackend,
        filters.SearchFilter,
        filters.OrderingFilter
    ]
    filterset_fields = ['owner', 'status']
    search_fields = ['name']
    ordering_fields = ['start_time', 'end_time', 'created_at']
    ordering = ['-created_at']

    def create(self, request, *args, **kwargs):
        return self._contest_requires_classroom_binding_response()

    @action(detail=True, methods=["get"], url_path="audience-options",
            permission_classes=[IsContestOwnerOrAdmin])
    def audience_options(self, request, pk=None):
        classroom = get_contest_classroom(self.get_object())
        if classroom is None:
            return Response([])
        students = classroom_students(classroom).order_by("user__username").values_list(
            "user_id", "user__username", "user__profile__display_name"
        )
        return Response([{"id": uid, "username": username, "name": name or ""}
                         for uid, username, name in students])

    def _resolve_exam_window_status(self, contest: Contest, now):
        if contest.status != "published":
            return "upcoming"
        if contest.end_time and now >= contest.end_time:
            return "ended"
        if contest.start_time and now < contest.start_time:
            return "upcoming"
        return "running"

    @staticmethod
    def _contest_requires_classroom_binding_response():
        return Response(
            {
                "error": {
                    "code": "contest_requires_classroom_binding",
                    "message": "This contest must be bound to a classroom.",
                    "type": "validation_error",
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    def _build_time_progress(self, contest: Contest, now):
        start_time = contest.start_time
        end_time = contest.end_time

        if not start_time or not end_time or end_time <= start_time:
            return {
                "total_seconds": 0,
                "elapsed_seconds": 0,
                "remaining_seconds": 0,
                "progress_percent": 0,
                "is_started": False,
                "is_ended": False,
            }

        total_seconds = max(0, int((end_time - start_time).total_seconds()))
        elapsed_seconds = int((now - start_time).total_seconds())
        elapsed_seconds = min(max(elapsed_seconds, 0), total_seconds)
        remaining_seconds = max(total_seconds - elapsed_seconds, 0)
        progress_percent = (
            round((elapsed_seconds / total_seconds) * 100, 2)
            if total_seconds > 0
            else 0
        )

        return {
            "total_seconds": total_seconds,
            "elapsed_seconds": elapsed_seconds,
            "remaining_seconds": remaining_seconds,
            "progress_percent": progress_percent,
            "is_started": now >= start_time,
            "is_ended": now >= end_time,
        }

    def get_queryset(self):
        """
        Filter contests based on classroom/contest relationships and user role.
        Draft contests are hidden from the default listing.
        """
        queryset = super().get_queryset()

        if self.action and self.action != "list":
            return queryset.select_related("owner")

        scope = self.request.query_params.get("scope", "visible")
        return queryset.optimized_for_list().visible_to(user=self.request.user, scope=scope)

    def get_serializer_class(self):
        if self.action == 'list':
            return ContestListSerializer

        if self.action in ['create', 'update', 'partial_update']:
            return ContestCreateUpdateSerializer

        return ContestDetailSerializer

    def handle_exception(self, exc) -> Response:
        from rest_framework.exceptions import NotAuthenticated, PermissionDenied

        if isinstance(exc, (NotAuthenticated, PermissionDenied)):
            error_response = getattr(self.request, "_permission_error", None)
            if error_response is not None:
                return error_response

        return super().handle_exception(exc)

    def perform_update(self, serializer):
        """
        Override to log contest update activity.
        """
        from ..services.exam_schedule import update_exam_schedule
        with transaction.atomic():
            locked = Contest.objects.select_for_update().get(pk=serializer.instance.pk)
            previous_status = locked.status
            previous_results = locked.results_published
            serializer.instance = locked
            # Recalculate an inferred cutoff from the locked schedule if another
            # teacher saved new dates between request validation and this lock.
            if "individual_duration_minutes" in serializer.validated_data and "end_time" not in serializer.initial_data:
                serializer.validated_data.pop("end_time", None)
            # Partial updates must validate against the latest locked counterpart.
            serializer.validate(serializer.validated_data)
            serializer.validated_data.pop("expected_schedule_revision", None)
            if serializer.validated_data.get("webcam_required") is True:
                ensure_webcam_can_be_required(locked)
            serializer.instance = update_exam_schedule(
                locked.pk,
                start_time=serializer.validated_data.get("start_time", locked.start_time),
                end_time=serializer.validated_data.get("end_time", locked.end_time),
                actor=self.request.user,
                pending_updates=serializer.validated_data,
            )
            instance = serializer.save()
            if previous_status == "draft" and instance.status == "published":
                reconcile_seats(instance)
            if "webcam_required" in serializer.validated_data:
                apply_webcam_setting_to_prepared_run(instance.id)
            prepare_integrity_session(instance.id, actor_id=self.request.user.id)
            notify_publication_changes(
                instance, previous_status, previous_results, actor_id=self.request.user.id,
            )
        cache.delete(f"contest_anticheat_config:{instance.id}")

        # Log activity - record what fields were changed
        changed_fields = []
        for field, value in serializer.validated_data.items():
            changed_fields.append(field)

        log_contest_activity(
            instance,
            self.request.user,
            'update_contest',
            f"Updated contest settings: {', '.join(changed_fields)}"
        )

    @action(
        detail=True,
        methods=['get'],
        permission_classes=[permissions.IsAuthenticated, ContestAccessPolicy],
        url_path='anticheat-config',
    )
    def anticheat_config(self, request, pk=None):
        """Return frontend anti-cheat runtime config for this contest."""
        contest = self.get_object()
        cache_key = f"contest_anticheat_config:{contest.id}"
        payload = cache.get(cache_key)
        if payload is None:
            payload = build_contest_anticheat_config(contest)
            cache.set(cache_key, payload, timeout=ANTICHEAT_CONFIG_CACHE_TTL_SECONDS)
        live_run = (
            ExamIntegrityRun.objects.filter(contest=contest, session_state__in=LIVE_SESSION_STATES)
            .exclude(data_state=ExamIntegrityRun.DataState.PURGED)
            .order_by("-created_at")
            .first()
        )
        if live_run is not None:
            participant = ContestParticipant.objects.filter(
                contest=contest,
                user=request.user,
            ).first()
            payload = {
                **payload,
                "integrity_run": {
                    "id": str(live_run.id),
                    "session_state": live_run.session_state,
                    "health": live_run.health,
                    "participant_id": str(participant.id) if participant else None,
                    "policy_snapshot": build_runtime_integrity_policy(contest, live_run),
                    "registry_snapshot": live_run.registry_snapshot,
                },
            }
        return Response(payload)

    @action(detail=True, methods=['post'], permission_classes=[IsContestOwnerOrAdmin])
    @transaction.atomic
    def toggle_status(self, request, pk=None):
        """
        Toggle contest status between published and draft.
        """
        contest = self.get_object()
        contest = Contest.objects.select_for_update().get(pk=contest.pk)
        previous_status = contest.status
        previous_results = contest.results_published
        from ..services.exam_validation import validate_individual_schedule
        validate_individual_schedule({"status": "draft" if contest.status == "published" else "published"}, contest)
        if contest.status == 'published':
            contest.status = 'draft'
            contest.results_published = False
        else:
            if not contest.start_time or not contest.end_time:
                return Response(
                    {'error': 'Start time and end time are required before publishing.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if contest.end_time <= contest.start_time:
                return Response(
                    {'error': 'End time must be after start time.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            validate_audience(contest, {"status": "published"})
            reconcile_seats(contest)
            contest.status = "published"
        contest.save(update_fields=['status', 'results_published'])
        prepare_integrity_session(contest.id, actor_id=request.user.id)
        notify_publication_changes(
            contest, previous_status, previous_results, actor_id=request.user.id,
        )

        # Log activity
        log_contest_activity(
            contest,
            request.user,
            'other',
            f"Toggled contest status to {contest.status}"
        )

        return Response({'status': contest.status})

    def destroy(self, request, *args, **kwargs):
        """
        Delete a contest. Any contest manager can delete it.
        """
        contest = self.get_object()
        if not IsContestOwnerOrAdmin().has_object_permission(request, self, contest):
            return Response(
                {'error': 'Only contest managers can delete this contest.'},
                status=status.HTTP_403_FORBIDDEN
            )
        return super().destroy(request, *args, **kwargs)

    @action(
        detail=True,
        methods=['get'],
        permission_classes=[IsContestOwnerOrAdmin],
        url_path='overview-metrics',
    )
    def overview_metrics(self, request, pk=None):
        contest = self.get_object()
        now = timezone.now()
        checkpoint_threshold = now - timezone.timedelta(seconds=90)

        user_ids = list(
            ContestParticipant.objects.filter(
                contest=contest,
                exam_status__in=ACTIVE_EXAM_STATUSES,
            )
            .values_list("user_id", flat=True)
            .distinct()
        )

        online_now = 0
        online_active_sessions = 0
        for user_id in user_ids:
            checkpoint_raw = get_last_checkpoint(contest.id, user_id)
            if checkpoint_raw:
                checkpoint_at = parse_datetime(checkpoint_raw)
                if checkpoint_at and timezone.is_naive(checkpoint_at):
                    checkpoint_at = timezone.make_aware(
                        checkpoint_at,
                        timezone.get_current_timezone(),
                    )
                if checkpoint_at and checkpoint_at >= checkpoint_threshold:
                    online_now += 1

            if get_active_session(contest.id, user_id):
                online_active_sessions += 1

        exam_status = self._resolve_exam_window_status(contest, now)
        return Response(
            {
                "online_now": online_now,
                "online_active_sessions": online_active_sessions,
                "exam": {
                    "status": exam_status,
                    "contest_type": contest.contest_type,
                },
                "time_progress": self._build_time_progress(contest, now),
            }
        )
