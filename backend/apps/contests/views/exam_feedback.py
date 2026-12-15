"""Collect a optional candidate product rating after a confirmed submission."""
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.contests.models import ContestParticipant, ExamExperienceFeedback, ExamStatus
from apps.contests.services.participation import is_contest_candidate


class ExperienceInput(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=1000, allow_blank=True, required=False, default="")


class ExamFeedbackView(APIView):
    permission_classes = [IsAuthenticated]

    def _attempt(self, request, contest_pk, *, lock=False):
        participants = ContestParticipant.objects.select_related("contest")
        if lock:
            participants = participants.select_for_update(of=("self",))
        participant = get_object_or_404(participants, contest_id=contest_pk, user=request.user)
        if participant.exam_status != ExamStatus.SUBMITTED or not is_contest_candidate(
            request.user, participant.contest
        ):
            raise PermissionDenied()
        return {"participant": participant, "attempt_id": participant.integrity_attempt_id}

    def get(self, request, contest_pk):
        attempt = self._attempt(request, contest_pk)
        return Response({"submitted": ExamExperienceFeedback.objects.filter(**attempt).exists()})

    @transaction.atomic
    def post(self, request, contest_pk):
        attempt = self._attempt(request, contest_pk, lock=True)
        payload = ExperienceInput(data=request.data)
        payload.is_valid(raise_exception=True)
        # A retry after a lost response must not overwrite the original rating.
        ExamExperienceFeedback.objects.get_or_create(**attempt, defaults=payload.validated_data)
        return Response({"submitted": True})
