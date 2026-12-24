"""ContestProblemViewSet -- reads and writes via ContestQuestionBinding."""
from django.db import transaction
from django.utils import timezone
from django.db.models import Max
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from ..models import (
    Contest,
    ContestParticipant,
    ExamStatus,
)
from ..serializers import ContestProblemSerializer
from ..permissions import can_list_contest_problems, can_manage_contest
from ..services.participation import require_exam_assignment
from ..services.question_edit_lock import lock_contest_for_question_edit
from ..services.activity_log import log_contest_activity
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset


def _max_score(value) -> int:
    try:
        score = int(value)
    except (TypeError, ValueError):
        score = 0
    if score <= 0:
        raise DRFValidationError({"max_score": ["max_score must be a positive integer"]})
    return score


class ContestProblemViewSet(viewsets.ModelViewSet):
    """
    ViewSet for contest coding problems.
    Primary model is ContestQuestionBinding.
    Supports: list, retrieve, create, update (partial), destroy.
    """
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = ContestProblemSerializer

    def get_queryset(self):
        contest_id = self.kwargs.get('contest_pk')
        if self.action == 'list':
            contest = get_object_or_404(Contest, pk=contest_id)
            participant = contest.registrations.filter(user=self.request.user).first()
            if not can_list_contest_problems(self.request.user, contest, participant):
                return ContestQuestionBinding.objects.none()
        from django.db.models import Exists, OuterRef
        from apps.question_bank.models import QuestionBankMembership
        return (
            ContestQuestionBinding.objects.filter(
                contest_id=contest_id,
                binding_type=QuestionAsset.AssetType.CODING,
            )
            .select_related('coding_problem', 'question_asset')
            .annotate(
                _in_question_bank=Exists(
                    QuestionBankMembership.objects.filter(
                        question_asset_id=OuterRef('question_asset_id'),
                    )
                ),
            )
            .order_by('order')
        )

    def _resolve_binding(self, *, contest_id, lookup_value):
        """Resolve a binding strictly by binding UUID."""
        import uuid as _uuid

        lookup_str = str(lookup_value)
        try:
            _uuid.UUID(lookup_str)
        except (ValueError, AttributeError):
            return None

        return (
            ContestQuestionBinding.objects.filter(
                contest_id=contest_id,
                binding_type=QuestionAsset.AssetType.CODING,
                id=lookup_str,
            )
            .select_related('coding_problem', 'question_asset')
            .first()
        )

    def retrieve(self, request, *args, **kwargs):
        contest_id = self.kwargs.get('contest_pk')
        lookup_value = self.kwargs.get('pk')
        binding = self._resolve_binding(contest_id=contest_id, lookup_value=lookup_value)
        if not binding:
            return Response(
                {'detail': 'Problem not found in this contest.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        contest = binding.contest
        user = request.user
        is_privileged = can_manage_contest(user, contest)

        if not is_privileged:
            require_exam_assignment(contest, user)
            # A missing attempt record means the contest has not been started:
            # the record is created on start, there is no registration step.
            participant = ContestParticipant.objects.filter(contest=contest, user=user).first()
            if participant is None or (
                not participant.started_at and participant.exam_status != ExamStatus.SUBMITTED
            ):
                return Response(
                    {'detail': 'You must start the contest to view problems.'},
                    status=status.HTTP_403_FORBIDDEN,
                )
            now = timezone.now()
            if contest.status == 'draft':
                return Response({'detail': 'Contest is not published.'}, status=status.HTTP_403_FORBIDDEN)
            if contest.start_time and now < contest.start_time:
                return Response({'detail': 'Contest has not started yet.'}, status=status.HTTP_403_FORBIDDEN)

        if not is_privileged and contest.individual_duration_minutes:
            from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
            try:
                SubmissionAccessPolicy.enforce_contest_submission(request.user, contest)
            except SubmissionAccessError as exc:
                return Response({"detail": exc.message}, status=status.HTTP_403_FORBIDDEN)

        # Serialize CodingProblem detail
        from apps.problems.serializers import ProblemDetailSerializer
        problem = binding.coding_problem
        if not problem:
            return Response({'detail': 'Coding problem not linked.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = ProblemDetailSerializer(
            problem,
            context={'request': request, 'include_all_test_cases': is_privileged},
        )
        data = serializer.data

        from ..services.question_translations import coding_fields, translation_data
        data.update(translation_data(binding, coding_fields(binding)))

        # Add binding-level fields
        data['score'] = binding.score
        data['max_score'] = binding.score
        data['label'] = binding.label
        data['binding_id'] = str(binding.id)
        data['source_bank'] = (
            {'id': str(binding.source_bank_id), 'name': binding.source_bank_name or ''}
            if binding.source_bank_id else None
        )
        data['source_question_id'] = binding.source_question_id
        data['source_mode'] = binding.source_mode

        return Response(data)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        """Create a new coding problem and bind it to the contest.

        Optional ``max_score`` sets what the problem is worth in this contest.
        """
        contest_id = self.kwargs.get('contest_pk')
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)
        score = _max_score(request.data.get("max_score", 100))

        from apps.problems.serializers import ProblemAdminSerializer
        data = request.data.copy()
        serializer = ProblemAdminSerializer(data=data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        problem = serializer.save(created_by=user)

        # Ensure asset exists
        if not problem.question_asset_id:
            from apps.question_bank.question_assets import ensure_problem_question_asset
            ensure_problem_question_asset(problem=problem, actor=user)
            problem.refresh_from_db(fields=["question_asset"])

        # Determine next order
        last_order = (
            ContestQuestionBinding.objects.filter(
                contest=contest, binding_type=QuestionAsset.AssetType.CODING,
            ).aggregate(max_order=Max('order'))['max_order']
        )
        next_order = (last_order if last_order is not None else -1) + 1

        # Primary write: ContestQuestionBinding
        binding = ContestQuestionBinding.objects.create(
            contest=contest,
            question_asset=problem.question_asset,
            coding_problem=problem,
            binding_type=QuestionAsset.AssetType.CODING,
            order=next_order,
            score=score,
            source_mode="manual",
            created_by=user,
        )

        response_data = serializer.data
        response_data['max_score'] = binding.score
        response_data['contest_id'] = contest.id
        response_data['binding_id'] = str(binding.id)

        log_contest_activity(
            contest, user, 'update_problem',
            f"Created new problem {problem.id} in contest",
        )
        return Response(response_data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        """Update a coding problem within the contest (partial update).

        Optional ``max_score`` changes what the problem is worth in this contest.
        """
        contest_id = self.kwargs.get('contest_pk')
        lookup_value = self.kwargs.get('pk')
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        binding = self._resolve_binding(contest_id=contest.id, lookup_value=lookup_value)
        if not binding:
            return Response({'detail': 'Problem not found in this contest.'}, status=status.HTTP_404_NOT_FOUND)

        problem = binding.coding_problem
        if not problem:
            return Response({'detail': 'Coding problem not linked.'}, status=status.HTTP_404_NOT_FOUND)

        from apps.problems.serializers import ProblemAdminSerializer
        serializer = ProblemAdminSerializer(problem, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        if "max_score" in request.data:
            binding.score = _max_score(request.data["max_score"])
            binding.save(update_fields=["score", "updated_at"])
        serializer.save()

        # Sync question asset after update
        from apps.question_bank.question_assets import ensure_problem_question_asset
        ensure_problem_question_asset(problem=problem, actor=user)
        problem.refresh_from_db()

        response_data = serializer.data
        response_data['max_score'] = binding.score
        response_data['binding_id'] = str(binding.id)

        log_contest_activity(
            contest, user, 'update_problem',
            f"Updated problem {problem.id} in contest",
        )
        return Response(response_data)

    def partial_update(self, request, *args, **kwargs):
        """PATCH support — delegates to update with partial=True."""
        return self.update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        """Remove a problem from the contest."""
        contest_id = self.kwargs.get('contest_pk')
        lookup_value = self.kwargs.get('pk')
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        binding = self._resolve_binding(contest_id=contest.id, lookup_value=lookup_value)
        if not binding:
            return Response({'detail': 'Problem not found in this contest.'}, status=status.HTTP_404_NOT_FOUND)

        label = str(binding.question_asset.title) if binding.question_asset else str(binding.coding_problem_id or binding.question_asset_id)
        question_asset = binding.question_asset
        coding_problem = binding.coding_problem

        binding.delete()

        # Clean up orphaned asset + problem if no other bindings or bank memberships
        from apps.question_bank.question_assets import cleanup_orphan_asset_if_needed
        cleanup_orphan_asset_if_needed(question_asset, coding_problem=coding_problem)

        log_contest_activity(
            contest, user, 'update_problem', f"Removed problem {label} from contest",
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["patch"], permission_classes=[permissions.IsAuthenticated], url_path="score")
    @transaction.atomic
    def update_score(self, request, *args, **kwargs):
        """Update contest-level score assignment for a binding."""
        contest_id = self.kwargs.get("contest_pk")
        binding_id = self.kwargs.get("pk")
        contest = get_object_or_404(Contest, pk=contest_id)

        if not can_manage_contest(request.user, contest):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        binding = self._resolve_binding(contest_id=contest.id, lookup_value=binding_id)
        if not binding:
            return Response({"detail": "Problem not found in this contest."}, status=status.HTTP_404_NOT_FOUND)

        max_score = _max_score(request.data.get("max_score"))
        binding.score = max_score
        binding.save(update_fields=["score", "updated_at"])

        title = str(binding.question_asset.title) if binding.question_asset else str(binding.coding_problem_id or binding.question_asset_id)
        log_contest_activity(
            contest, request.user, 'update_problem', f"Updated problem {title} score to {max_score}",
        )
        return Response({
            "id": str(binding.id),
            "problem_id": str(binding.coding_problem_id) if binding.coding_problem_id else None,
            "max_score": binding.score,
            "score": binding.score,
        })

    @action(detail=False, methods=["post"], url_path="import-from-bank")
    @transaction.atomic
    def import_from_bank(self, request, *args, **kwargs):
        """Batch-import coding problems from a question bank.

        Payload: {"items": [{"question_bank_id": "...", "question_id": "..."}, ...]}
        Same contract as exam-questions/import-from-bank/ for consistency.
        """
        contest_id = self.kwargs.get("contest_pk")
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        items = request.data.get("items", [])
        if not isinstance(items, list) or not items:
            raise DRFValidationError("items must be a non-empty list")

        from apps.contests.services.contest_problem_service import materialize_problem_from_bank_item
        from apps.question_bank.import_resolver import resolve_bank_question_for_import

        last_order = (
            ContestQuestionBinding.objects.filter(
                contest=contest, binding_type=QuestionAsset.AssetType.CODING,
            ).aggregate(max_order=Max("order"))["max_order"]
        )
        next_order = (last_order if last_order is not None else -1) + 1
        created_bindings = []

        for item in items:
            if not isinstance(item, dict):
                raise DRFValidationError("Invalid item payload")

            question_bank_id = item.get("question_bank_id")
            question_id = item.get("question_id")
            if not question_bank_id or question_id is None:
                raise DRFValidationError("Each item requires question_bank_id and question_id")

            bank, bank_item = resolve_bank_question_for_import(
                user=user,
                question_bank_id=question_bank_id,
                question_id=question_id,
                allowed_question_types={"coding"},
                invalid_type_message="Only coding bank questions can be imported here",
            )

            problem = materialize_problem_from_bank_item(
                contest=contest, bank_item=bank_item, user=user, request=request,
            )

            if not problem.question_asset_id:
                from apps.question_bank.question_assets import ensure_problem_question_asset
                ensure_problem_question_asset(problem=problem, actor=user)
                problem.refresh_from_db(fields=["question_asset"])

            requested = item.get("max_score")
            max_score = max(1, int(requested)) if requested is not None else 100

            binding = ContestQuestionBinding.objects.create(
                contest=contest,
                question_asset=problem.question_asset,
                coding_problem=problem,
                binding_type=QuestionAsset.AssetType.CODING,
                order=next_order,
                score=max_score,
                source_bank_id=bank.uuid,
                source_bank_name=bank.name,
                source_question_id=bank_item.id,
                source_mode="copy",
                created_by=user,
            )

            created_bindings.append(binding)
            next_order += 1

        log_contest_activity(
            contest, user, "update_problem",
            f"Imported {len(created_bindings)} coding problems from bank",
        )

        serializer = ContestProblemSerializer(
            self.get_queryset(), many=True, context={"request": request},
        )
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="duplicate")
    @transaction.atomic
    def duplicate(self, request, *args, **kwargs):
        """Clone an existing coding problem within the contest."""
        contest_id = self.kwargs.get("contest_pk")
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        problem_id = request.data.get("problem_id")
        if not problem_id:
            raise DRFValidationError("problem_id is required")

        from apps.problems.models import CodingProblem
        source = CodingProblem.objects.filter(id=problem_id).first()
        if not source:
            return Response({"detail": "Problem not found"}, status=status.HTTP_404_NOT_FOUND)

        from apps.problems.services import ProblemService
        problem = ProblemService.clone_problem(source, contest, user)

        if not problem.question_asset_id:
            from apps.question_bank.question_assets import ensure_problem_question_asset
            ensure_problem_question_asset(problem=problem, actor=user)
            problem.refresh_from_db(fields=["question_asset"])

        last_order = ContestQuestionBinding.objects.filter(
            contest=contest, binding_type=QuestionAsset.AssetType.CODING,
        ).aggregate(max_order=Max("order"))["max_order"]
        next_order = (last_order if last_order is not None else -1) + 1

        requested = request.data.get("max_score")
        max_score = max(1, int(requested)) if requested is not None else 100

        binding = ContestQuestionBinding.objects.create(
            contest=contest, question_asset=problem.question_asset,
            coding_problem=problem,
            binding_type=QuestionAsset.AssetType.CODING,
            order=next_order, score=max_score, source_mode="copy", created_by=user,
        )

        log_contest_activity(
            contest, user, "update_problem", f"Duplicated problem {source.id}",
        )

        from apps.problems.serializers import ProblemListSerializer
        data = ProblemListSerializer(problem, context={"request": request}).data
        data["binding_id"] = str(binding.id)
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="reorder")
    @transaction.atomic
    def reorder(self, request, *args, **kwargs):
        """Reorder coding problems. Payload: {"orders": [{"id": "...", "order": N}, ...]}"""
        contest_id = self.kwargs.get("contest_pk")
        contest = get_object_or_404(Contest, pk=contest_id)
        user = request.user

        if not can_manage_contest(user, contest):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        contest = lock_contest_for_question_edit(contest=contest)

        orders = request.data.get("orders", [])
        if not orders:
            raise DRFValidationError("No orders provided")

        import uuid as _uuid
        for item in orders:
            item_id = item.get("id")
            new_order = item.get("order")
            if item_id is None or new_order is None:
                continue
            item_str = str(item_id)
            try:
                _uuid.UUID(item_str)
                is_uuid = True
            except (ValueError, AttributeError):
                is_uuid = False

            if is_uuid:
                ContestQuestionBinding.objects.filter(
                    contest=contest, id=item_str,
                ).update(order=new_order)

        # Normalize to sequential 0, 1, 2...
        bindings = ContestQuestionBinding.objects.filter(
            contest=contest, binding_type=QuestionAsset.AssetType.CODING,
        ).order_by("order", "created_at")
        for i, b in enumerate(bindings):
            if b.order != i:
                b.order = i
                b.save(update_fields=["order", "updated_at"])
        log_contest_activity(contest, user, "update_problem", "Reordered coding problems")
        return Response({"status": "reordered"})
