"""Import, copy and order coding problems."""
from django.db import transaction
from django.db.models import Max
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

from ..models import Contest
from ..serializers import ContestProblemSerializer
from ..permissions import can_manage_contest
from ..services.question_edit_lock import lock_contest_for_question_edit
from ..services.activity_log import log_contest_activity


class ProblemCollectionMixin:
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
