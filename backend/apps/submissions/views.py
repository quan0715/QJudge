"""
Views for submissions app.
"""
from rest_framework import viewsets, permissions, filters, status
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from django_filters.rest_framework import DjangoFilterBackend
from .models import Submission
from .serializers import (
    SubmissionListSerializer,
    SubmissionDetailSerializer,
    CreateSubmissionSerializer,
)
from .access_policy import SubmissionAccessError, SubmissionAccessPolicy
from .services import SubmissionService


class SubmissionPagination(PageNumberPagination):
    page_size_query_param = "page_size"
    max_page_size = 100


class SubmissionViewSet(viewsets.ModelViewSet):
    """
    ViewSet for viewing and creating submissions.
    """
    http_method_names = ["get", "post", "head", "options"]
    rehearsal = False
    queryset = Submission.objects.all()
    pagination_class = SubmissionPagination
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [
        DjangoFilterBackend,
        filters.OrderingFilter
    ]
    filterset_fields = [
        'problem', 'contest', 'status', 'language', 'user'
    ]
    ordering_fields = ['created_at', 'score', 'exec_time']
    ordering = ['-created_at']
    
    # Date range filtering (default: last 3 months)
    DEFAULT_DATE_RANGE_DAYS = 90
    
    def filter_queryset(self, queryset):
        """
        Override to disable filtering for non-list actions.
        This ensures retrieve/update/delete can access any submission by ID.
        """
        if self.action != 'list':
            return queryset
        return super().filter_queryset(queryset)
    
    def get_queryset(self):
        """
        Optimized queryset with proper select_related and only() for list view.
        
        Rules:
        - Managers can see all submissions in their contests.
        - Coding candidates only see their own records, even with an open scoreboard.
        - Detail view (code) is restricted (handled in retrieve).
        """
        queryset = super().get_queryset()
        if self.rehearsal:
            from apps.contests.models import Contest
            user = self.request.user
            queryset = Submission.all_records.filter(
                is_rehearsal=True, user=user, contest__in=Contest.objects.visible_to(user=user, scope="manage"),
            )

        if self.action != "list":
            return queryset.optimized_for_detail()

        contest_id = self.kwargs.get("contest_pk") or self.request.query_params.get("contest")
        include_all = self.request.query_params.get("include_all", "false").lower() == "true"
        created_after = self.request.query_params.get("created_after")

        return queryset.visible_to(
            user=self.request.user,
            contest_id=contest_id,
            include_all=include_all,
            created_after=created_after,
            date_range_days=self.DEFAULT_DATE_RANGE_DAYS,
        )
    
    def get_serializer_class(self):
        if self.action == 'create':
            return CreateSubmissionSerializer
        if self.action == 'retrieve':
            return SubmissionDetailSerializer
        return SubmissionListSerializer
    
    def retrieve(self, request, *args, **kwargs):
        """
        Get submission details.
        Only the submitter, platform admins, and managers of the submission's contest can view.
        """
        instance = self.get_object()
        user = request.user

        is_owner = instance.user == user
        is_platform_admin = user.is_staff or user.is_superuser
        is_contest_admin = (
            instance.contest
            and SubmissionAccessPolicy.is_privileged(user, instance.contest)
        )

        if not (is_owner or is_platform_admin or is_contest_admin):
            return Response(
                {'detail': 'You do not have permission to view this submission details.'},
                status=status.HTTP_403_FORBIDDEN
            )
            
        serializer = self.get_serializer(instance)
        return Response(serializer.data)
    
    def perform_create(self, serializer):
        """
        Create submission and trigger judging task.
        All dispatch and activity-logging logic lives in SubmissionService.
        """
        user = self.request.user
        contest = serializer.validated_data['contest']

        # Device guard for contest submissions with anticheat enabled
        if not self.rehearsal and getattr(contest, "cheat_detection_enabled", False):
            from apps.contests.models import ContestParticipant
            from apps.contests.services.anti_cheat_session import build_device_conflict_payload
            participant = ContestParticipant.objects.filter(
                contest=contest, user=user
            ).first()
            if participant:
                conflict_payload = build_device_conflict_payload(contest, participant, self.request)
                if conflict_payload is not None:
                    from rest_framework.exceptions import PermissionDenied as DRFPermissionDenied
                    raise DRFPermissionDenied(
                        "Another device is currently active for this exam session."
                    )

        try:
            submission = SubmissionService.create_and_dispatch(
                user=user,
                data=serializer.validated_data,
                contest_id=contest.id,
                rehearsal=self.rehearsal,
            )
        except SubmissionAccessError as exc:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied(exc.message) from exc

        serializer.instance = submission


class RehearsalSubmissionViewSet(SubmissionViewSet):
    """Same API and judge. The route selects the scope, never a client-supplied model field."""

    rehearsal = True
