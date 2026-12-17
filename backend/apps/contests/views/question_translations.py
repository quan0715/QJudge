from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.contests.models import Contest
from apps.contests.permissions import can_manage_contest
from apps.contests.services.question_translations import (
    LANGUAGES, dashboard, editable, hashes, items, language_of, version,
)
from apps.contests.services.translation_jobs import enqueue
from apps.question_bank.models import ContestQuestionTranslation
from apps.question_bank.question_assets import ensure_contest_binding_for_exam_question


class TranslationConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The question or translation changed. Reload before saving."


class BatchInput(serializers.Serializer):
    target_languages = serializers.ListField(
        child=serializers.ChoiceField(choices=LANGUAGES), allow_empty=False, max_length=len(LANGUAGES)
    )
    source_language = serializers.ChoiceField(choices=LANGUAGES, required=False)
    question_ids = serializers.ListField(child=serializers.UUIDField(), required=False, allow_empty=False)


class EditInput(serializers.Serializer):
    question_id = serializers.UUIDField()
    source_language = serializers.ChoiceField(choices=LANGUAGES, required=False)
    language = serializers.ChoiceField(choices=LANGUAGES, required=False)
    fields = serializers.DictField(child=serializers.CharField(trim_whitespace=False), required=False, allow_empty=False)
    # The source text each field was translated from; a field whose source has since changed is refused.
    sources = serializers.DictField(child=serializers.CharField(trim_whitespace=False, allow_blank=True), required=False)
    revision = serializers.CharField(required=False)


def managed_contest(request, contest_pk, write=False):
    qs = Contest.objects.select_for_update() if write else Contest.objects.all()
    contest = get_object_or_404(qs, pk=contest_pk)
    if not can_manage_contest(request.user, contest):
        raise PermissionDenied()
    if write and not editable(contest):
        raise TranslationConflict("Translations can only be prepared before the contest starts.")
    return contest


def set_source(binding, fields, language):
    language = language or language_of(binding, fields)
    if binding.source_language != language:
        binding.source_language = language
        binding.save(update_fields=["source_language"])
    return language


def translation_owner(target):
    return {"contest": target} if isinstance(target, Contest) else {"binding": target}


class QuestionTranslationsView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.scope = request.query_params.get("scope", "questions")
        if self.scope not in ("questions", "instructions"):
            raise ValidationError({"scope": "Unknown translation scope."})

    def get(self, request, contest_pk):
        return Response(dashboard(managed_contest(request, contest_pk), self.scope))

    def post(self, request, contest_pk):
        data = BatchInput(data=request.data)
        data.is_valid(raise_exception=True)
        data = data.validated_data
        selected = {str(i) for i in data.get("question_ids", [])}
        with transaction.atomic():
            contest = managed_contest(request, contest_pk, write=True)
            questions = list(items(contest, self.scope))
            if selected - {item[0] for item in questions}:
                raise ValidationError({"question_ids": "Unknown question in this contest."})
            for key, binding, fields, question in questions:
                if (selected and key not in selected) or not fields:
                    continue
                if binding is None:
                    binding = ensure_contest_binding_for_exam_question(exam_question=question, actor=request.user)
                source = set_source(binding, fields, data.get("source_language"))
                current = hashes(fields, source)
                for lang in dict.fromkeys(data["target_languages"]):
                    if lang != source:
                        row, _ = ContestQuestionTranslation.objects.get_or_create(**translation_owner(binding), language=lang)
                        enqueue(row, current, request.user)
        return Response(dashboard(contest, self.scope), status=status.HTTP_202_ACCEPTED)

    @transaction.atomic
    def patch(self, request, contest_pk):
        contest = managed_contest(request, contest_pk, write=True)
        data = EditInput(data=request.data)
        data.is_valid(raise_exception=True)
        data = data.validated_data
        item = next((item for item in items(contest, self.scope) if item[0] == str(data["question_id"])), None)
        if not item:
            raise ValidationError({"question_id": "Unknown question in this contest."})
        _, binding, fields, question = item
        if binding is None:
            binding = ensure_contest_binding_for_exam_question(exam_question=question, actor=request.user)
        if "source_language" in data:
            if "fields" in data or "language" in data:
                raise ValidationError("Change the source language separately.")
            set_source(binding, fields, data["source_language"])
        else:
            if not all(k in data for k in ("language", "fields", "revision", "sources")):
                raise ValidationError("A language, fields, sources and revision are required.")
            source = language_of(binding, fields)
            if data["language"] == source or data["fields"].keys() - fields.keys():
                raise ValidationError("Invalid translation language or field.")
            row = get_object_or_404(ContestQuestionTranslation, **translation_owner(binding), language=data["language"])
            current = hashes(fields, source)
            if version(row, current)["revision"] != data["revision"]:
                raise TranslationConflict()
            if any(
                key not in data["sources"] or hashes({key: data["sources"][key]}, source)[key] != current[key]
                for key in data["fields"]
            ):
                raise TranslationConflict("The original changed while this translation was being edited.")
            for key, text in data["fields"].items():
                row.fields[key] = text
                row.source_hashes[key] = current[key]
                row.suggestions.pop(key, None)
            row.manual_fields = sorted(set(row.manual_fields) | data["fields"].keys())
            row.job_id = None
            row.status = "idle"
            row.save()
        return Response(dashboard(contest, self.scope))
