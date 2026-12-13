"""ContestExamQuestionGroupViewSet."""

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError as DRFValidationError
from rest_framework.response import Response

from ..models import Contest, ExamQuestion, ExamQuestionGroup
from ..permissions import can_manage_contest
from ..serializers import ExamQuestionGroupSerializer
from ..services.question_edit_lock import lock_contest_for_question_edit
from ..services.paper_sections import paper_groups, paper_sections, save_section_order
from ..services.activity_log import log_contest_activity


class ContestExamQuestionGroupViewSet(viewsets.ModelViewSet):
    """CRUD for contest-local paper exam question groups."""

    serializer_class = ExamQuestionGroupSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def _get_contest(self):
        return get_object_or_404(Contest, pk=self.kwargs.get('contest_pk'))

    def _ensure_admin_permission(self, contest):
        if not can_manage_contest(self.request.user, contest):
            raise PermissionDenied('Only contest owner/admin can manage exam question groups')

    def get_queryset(self):
        contest = self._get_contest()
        self._ensure_admin_permission(contest)
        return paper_groups(contest)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['contest'] = self._get_contest()
        return context

    @transaction.atomic
    def perform_create(self, serializer):
        contest = self._get_contest()
        self._ensure_admin_permission(contest)
        contest = lock_contest_for_question_edit(contest=contest)
        serializer.save(contest=contest)
        log_contest_activity(
            contest,
            self.request.user,
            'update_problem',
            'Created exam question group',
        )

    @transaction.atomic
    def perform_update(self, serializer):
        contest = self._get_contest()
        self._ensure_admin_permission(contest)
        contest = Contest.objects.select_for_update().get(pk=contest.pk)
        group = get_object_or_404(ExamQuestionGroup, pk=serializer.instance.pk, contest=contest)
        serializer.instance = group
        serializer.save()
        log_contest_activity(
            contest,
            self.request.user,
            'update_problem',
            'Updated exam question group',
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        contest = self._get_contest()
        self._ensure_admin_permission(contest)
        contest = lock_contest_for_question_edit(contest=contest)
        instance.delete()
        log_contest_activity(
            contest,
            self.request.user,
            'update_problem',
            'Deleted exam question group',
        )

    @action(detail=False, methods=['post'], url_path='reorder')
    @transaction.atomic
    def reorder(self, request, contest_pk=None):
        contest = self._get_contest()
        self._ensure_admin_permission(contest)
        contest = lock_contest_for_question_edit(contest=contest)

        groups = request.data.get('groups', [])
        if not isinstance(groups, list) or not groups:
            raise DRFValidationError('groups must be a non-empty list')

        requested_orders = {}
        for item in groups:
            if not isinstance(item, dict) or item.get('id') is None or item.get('order') is None:
                raise DRFValidationError('each group requires id and order')
            try:
                requested_orders[str(item['id'])] = int(item['order'])
            except (TypeError, ValueError):
                raise DRFValidationError({'order': 'order must be an integer'})

        ExamQuestionGroup.objects.select_for_update().filter(contest=contest).exists()
        ExamQuestion.objects.select_for_update().filter(contest=contest).exists()

        known_group_ids = set(
            ExamQuestionGroup.objects.filter(contest=contest, id__in=requested_orders.keys())
            .values_list('id', flat=True)
        )
        if len(known_group_ids) != len(requested_orders):
            raise DRFValidationError('group not found in this contest')

        questions = ExamQuestion.objects.filter(contest=contest).select_related('group').order_by('order', 'id')
        sections = paper_sections(questions)
        sections.sort(
            key=lambda section: (
                requested_orders.get(str(section['group'].id), section['first_order'])
                if section['kind'] == 'group'
                else section['first_order'],
                0 if section['kind'] == 'group' and str(section['group'].id) in requested_orders else 1,
                section['first_order'],
            )
        )

        save_section_order(sections)

        log_contest_activity(
            contest,
            request.user,
            'update_problem',
            'Reordered exam question groups',
        )

        serializer = self.get_serializer(self.get_queryset(), many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
