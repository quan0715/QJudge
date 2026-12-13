from math import ceil, sqrt

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.users.models import UserProfile

from ..models import Contest, ExamSeatPlan, ExamStatus
from ..permissions import IsContestOwnerOrAdmin
from ..services.participation import roster_user_ids


MAX_TRACKS = 40


def _initial_grid(roster_size):
    # Aim for a landscape room (six rows of ten for a class of 60).
    seats = min(max(roster_size, 1), MAX_TRACKS ** 2)
    rows = max(ceil(seats / MAX_TRACKS), round(sqrt(seats * 3 / 5)))
    columns = ceil(seats / rows)
    # Leave the unused end of the last row as full-width floor.
    return [["" if r * columns + c < seats else 0 for c in range(columns)] for r in range(rows)]


def _seat_grid(contest, plan):
    if plan is not None:
        return plan.grid
    return _initial_grid(len(roster_user_ids(contest)))


@extend_schema_field({
    "oneOf": [
        {"type": "string", "maxLength": 64, "nullable": True},
        {"type": "integer", "enum": [0]},
        {"type": "boolean", "enum": [False]},
    ],
})
class SeatCellField(serializers.CharField):
    """Preserve JSON types. Python equates the floor marker (0) with False."""

    @staticmethod
    def is_marker(value):
        return value is False or (type(value) is int and value == 0)

    def run_validation(self, data=serializers.empty):
        if self.is_marker(data):
            return data
        return super().run_validation(data)

    def to_representation(self, value):
        return value if self.is_marker(value) else super().to_representation(value)


class SeatDoorsSerializer(serializers.Serializer):
    # Sides are relative to a student facing the board.
    front = serializers.ChoiceField(choices=("left", "right", "none"))
    rear = serializers.ChoiceField(choices=("left", "right", "none"))


class MySeatSerializer(serializers.Serializer):
    row = serializers.IntegerField(min_value=1)
    column = serializers.IntegerField(min_value=1)
    doors = SeatDoorsSerializer(required=False)
    grid = serializers.ListField(child=serializers.ListField(
        child=SeatCellField(allow_null=True, allow_blank=True, max_length=0),
    ))


class MySeatResponseSerializer(serializers.Serializer):
    seat = MySeatSerializer(allow_null=True)
    excluded = serializers.BooleanField(required=False)


class RoomSerializer(serializers.Serializer):
    doors = SeatDoorsSerializer(required=False)
    version = serializers.IntegerField(min_value=0)
    # null = half-width aisle, 0 = full-width floor, false = disabled desk, "" = free desk, other strings = roster IDs.
    grid = serializers.ListField(
        min_length=1, max_length=MAX_TRACKS,
        child=serializers.ListField(min_length=1, max_length=MAX_TRACKS, child=SeatCellField(
            allow_null=True, allow_blank=True, max_length=64,
        )),
    )


class SeatPlanSerializer(RoomSerializer):
    excluded_user_ids = serializers.ListField(
        child=serializers.CharField(max_length=64), required=False,
    )

    def validate(self, attrs):
        grid = attrs["grid"]
        if any(len(row) != len(grid[0]) for row in grid):
            raise serializers.ValidationError("Rows must have equal width.")
        assigned = [seat for row in grid for seat in row if seat]
        if len(assigned) != len(set(assigned)):
            raise serializers.ValidationError("Each student may occupy only one seat.")
        roster = {str(uid) for uid in roster_user_ids(self.context["contest"])}
        if not set(assigned) <= roster:
            raise serializers.ValidationError("An assigned student is no longer on the roster.")
        previous = self.context["excluded_user_ids"]
        excluded = attrs.get("excluded_user_ids", previous)
        ids = set(excluded)
        if len(ids) != len(excluded) or not ids <= roster | set(previous):
            raise serializers.ValidationError({"excluded_user_ids": "Expected unique roster members."})
        if ids.intersection(assigned):
            raise serializers.ValidationError({"grid": "An excluded student cannot occupy a seat."})
        # Dropping a member must not prevent the teacher from saving the rest of the room.
        attrs["excluded_user_ids"] = [uid for uid in excluded if uid in roster]
        return attrs


def _plan_data(version, grid, doors, excluded):
    result = {"version": version, "grid": grid}
    if doors:
        result["doors"] = doors
    if excluded:
        result["excluded_user_ids"] = excluded
    return result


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
            doors = plan.doors if plan else {}
            excluded = plan.excluded_user_ids if plan else []
            if request.method == "GET":
                return Response(_plan_data(version, _seat_grid(contest, plan), doors, excluded))
            payload = SeatPlanSerializer(
                data=request.data, context={"contest": contest, "excluded_user_ids": excluded},
            )
            payload.is_valid(raise_exception=True)
            if payload.validated_data["version"] != version:
                return Response({"detail": "The seat plan has changed."}, status=409)
            grid = payload.validated_data["grid"]
            doors = payload.validated_data.get("doors", doors)
            excluded = payload.validated_data["excluded_user_ids"]
            ExamSeatPlan.objects.update_or_create(
                contest=contest, defaults={
                    "grid": grid, "doors": doors, "version": version + 1, "excluded_user_ids": excluded,
                },
            )
            return Response(_plan_data(version + 1, grid, doors, excluded))

    @extend_schema(responses=MySeatResponseSerializer)
    @action(detail=True, methods=["get"], url_path="my-seat")
    def my_seat(self, request, pk=None):
        """ContestAccessPolicy checks classroom membership even before check-in."""
        contest = self.get_object()
        if (
            not contest.seating_enabled
            or contest.status != "published"
            or contest.results_published
            or (contest.end_time and timezone.now() >= contest.end_time)
            or contest.registrations.filter(user=request.user).exclude(
                exam_status=ExamStatus.NOT_STARTED, started_at__isnull=True,
            ).exists()
        ):
            return Response(status=404)

        plan = ExamSeatPlan.objects.filter(contest=contest).first()
        seat = None
        uid = str(request.user.pk)
        if plan and uid in plan.excluded_user_ids:
            return Response({"seat": None, "excluded": True}, headers={"Cache-Control": "private, no-store"})
        if plan:
            for row, line in enumerate(plan.grid, start=1):
                if uid in line:
                    # Occupied and vacant desks must be indistinguishable on the wire.
                    seat = {
                        "row": row, "column": line.index(uid) + 1,
                        "grid": [["" if isinstance(cell, str) else cell for cell in cells] for cells in plan.grid],
                        **({"doors": plan.doors} if plan.doors else {}),
                    }
                    break
        return Response({"seat": seat}, headers={"Cache-Control": "private, no-store"})

    @extend_schema(responses=RoomSerializer)
    @action(detail=True, methods=["get"], url_path="seat-projection",
            permission_classes=[IsContestOwnerOrAdmin])
    def seat_projection(self, request, pk=None):
        contest = self.get_object()
        if not contest.seating_enabled:
            return Response(status=404)
        plan = ExamSeatPlan.objects.filter(contest=contest).first()
        grid = _seat_grid(contest, plan)
        occupied = {seat for row in grid for seat in row if seat}
        # Never use a username, email, or attempt detail as a projector label.
        eligible = [uid for uid in roster_user_ids(contest) if str(uid) in occupied] if occupied else []
        labels = {
            str(uid): name.strip()
            for uid, name in UserProfile.objects.filter(user_id__in=eligible).values_list("user_id", "display_name")
        }
        return Response({
            "grid": [[labels.get(seat, "") if seat else seat for seat in row] for row in grid],
            "version": plan.version if plan else 0,
            **({"doors": plan.doors} if plan and plan.doors else {}),
        })
