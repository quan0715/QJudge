"""Save a teacher hand-in without entering the student lifecycle."""
import json

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.contests.models import Contest
from apps.contests.permissions import can_manage_contest
from apps.contests.serializers import ExamAnswerSubmitSerializer, MAX_SUBJECTIVE_ANSWER_TEXT_BYTES
from apps.contests.services.open_answer_document import validate_open_answer_document
from .models import RehearsalReceipt, Submission


class HandIn(serializers.Serializer):
    request_id = serializers.UUIDField()
    answers = ExamAnswerSubmitSerializer(many=True, default=list)

    def validate_answers(self, rows):
        contest = self.context["contest"]
        if not rows:
            return {}
        ids = {row["question_id"] for row in rows}
        if (contest.contest_type != "paper_exam" or len(ids) != len(rows)
                or contest.exam_questions.filter(pk__in=ids).count() != len(ids)):
            raise serializers.ValidationError("Invalid questions for this paper.")
        for row in rows:
            answer = row["answer"]
            if "document" in answer:
                validate_open_answer_document(answer["document"])
                if len(json.dumps(answer["document"], ensure_ascii=False).encode()) > MAX_SUBJECTIVE_ANSWER_TEXT_BYTES:
                    raise serializers.ValidationError("Open answer document exceeds 32 KB.")
        return {str(row["question_id"]): row["answer"] for row in rows}


class RehearsalHandInView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, contest_id):
        contest = get_object_or_404(Contest, pk=contest_id)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied()
        payload = HandIn(data=request.data, context={"contest": contest})
        payload.is_valid(raise_exception=True)
        # Snapshot the latest submission per current question. The same rows get
        # updated by the judge, so a receipt never freezes a pending verdict.
        ids = []
        if contest.contest_type == "coding":
            ids = list(Submission.all_records.filter(
                user=request.user, contest=contest, is_rehearsal=True, contest_question_binding__contest=contest,
            ).order_by("problem_id", "-created_at", "-id").distinct("problem_id").values_list("id", flat=True))
        receipt, created = RehearsalReceipt.objects.get_or_create(
            user=request.user, contest=contest, request_id=payload.validated_data["request_id"],
            defaults={"answers": payload.validated_data["answers"], "submission_ids": ids},
        )
        return Response({"id": receipt.pk, "submitted_at": receipt.submitted_at}, status=201 if created else 200)
