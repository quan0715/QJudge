from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import Contest, ExamSeatPlan
from ..permissions import IsContestOwnerOrAdmin
from ..services.participation import roster_user_ids


class SeatPlanSerializer(serializers.Serializer):
    version = serializers.IntegerField(min_value=0)
    # null is an aisle, an empty string an available seat, otherwise a roster user id.
    grid = serializers.ListField(
        min_length=1, max_length=40,
        child=serializers.ListField(min_length=1, max_length=40, child=serializers.CharField(
            allow_null=True, allow_blank=True, max_length=64,
        )),
    )

    def validate_grid(self, grid):
        if any(len(row) != len(grid[0]) for row in grid):
            raise serializers.ValidationError("Rows must have equal width.")
        assigned = [seat for row in grid for seat in row if seat]
        if len(assigned) != len(set(assigned)):
            raise serializers.ValidationError("Each student may occupy only one seat.")
        roster = {str(uid) for uid in roster_user_ids(self.context["contest"])}
        if not set(assigned) <= roster:
            raise serializers.ValidationError("An assigned student is no longer on the roster.")
        return grid


class SeatingMixin:
    @extend_schema(request=SeatPlanSerializer, responses=SeatPlanSerializer)
    @action(detail=True, methods=["get", "put"], url_path="seat-plan",
            permission_classes=[IsContestOwnerOrAdmin])
    def seat_plan(self, request, pk=None):
        contest = self.get_object()
        with transaction.atomic():
            if request.method == "PUT":
                contest = Contest.objects.select_for_update().get(pk=contest.pk)
            if not contest.seating_enabled:
                return Response(status=404)
            plan = ExamSeatPlan.objects.filter(contest=contest).first()
            version = plan.version if plan else 0
            if request.method == "GET":
                grid = plan.grid if plan else [["", "", "", None, "", "", ""] for _ in range(5)]
                return Response({"version": version, "grid": grid})
            payload = SeatPlanSerializer(data=request.data, context={"contest": contest})
            payload.is_valid(raise_exception=True)
            if payload.validated_data["version"] != version:
                return Response({"detail": "The seat plan has changed."}, status=409)
            grid = payload.validated_data["grid"]
            ExamSeatPlan.objects.update_or_create(
                contest=contest, defaults={"grid": grid, "version": version + 1},
            )
            return Response({"grid": grid, "version": version + 1})
