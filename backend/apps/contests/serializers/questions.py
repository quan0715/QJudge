"""Coding bindings and exam paper questions."""
from drf_spectacular.utils import extend_schema_field, inline_serializer
from rest_framework import serializers
from django.db.models import Sum

from ..models import ExamQuestion, ExamQuestionAnswerFormat, ExamQuestionGroup, ExamQuestionType
from ..permissions import can_manage_contest
from ..services.objective_answer import objective_answer_error
from ..services.open_answer_document import validate_open_answer_document
from ..services.question_context import question_prompt_with_context


class SourceBankMixin:
    @extend_schema_field(inline_serializer(
        name="SourceBankInfo",
        fields={
            "id": serializers.CharField(),
            "name": serializers.CharField(),
        },
        allow_null=True,
    ))
    def get_source_bank(self, obj):
        if not obj.source_bank_id:
            return None
        return {
            'id': str(obj.source_bank_id),
            'name': obj.source_bank_name or '',
        }


class ContestProblemSerializer(SourceBankMixin, serializers.ModelSerializer):
    """
    Serializer for coding problems within a contest.
    Reads from ContestQuestionBinding. The ``id`` field is the binding UUID.
    """
    from apps.question_bank.models import ContestQuestionBinding

    problem_id = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    difficulty = serializers.SerializerMethodField()
    label = serializers.CharField(read_only=True)
    score = serializers.SerializerMethodField()
    max_score = serializers.SerializerMethodField()
    source_bank = serializers.SerializerMethodField()
    source_question_id = serializers.UUIDField(read_only=True)
    source_mode = serializers.CharField(read_only=True)
    user_status = serializers.SerializerMethodField()
    user_score = serializers.SerializerMethodField()
    submission_count = serializers.SerializerMethodField()
    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.SerializerMethodField()
    in_question_bank = serializers.SerializerMethodField()

    class Meta:
        from apps.question_bank.models import ContestQuestionBinding
        model = ContestQuestionBinding
        fields = [
            'id',
            'problem_id',
            'title',
            'label',
            'order',
            'score',
            'max_score',
            'source_bank',
            'source_question_id',
            'source_mode',
            'question_asset_id',
            'binding_id',
            'difficulty',
            'user_status',
            'user_score',
            'submission_count',
            'in_question_bank',
        ]

    @extend_schema_field(serializers.UUIDField(allow_null=True))
    def get_problem_id(self, obj):
        if obj.coding_problem_id:
            return str(obj.coding_problem_id)
        return str(obj.question_asset_id) if obj.question_asset_id else None

    @extend_schema_field(serializers.CharField())
    def get_title(self, obj):
        return obj.question_asset.title

    @extend_schema_field(serializers.CharField())
    def get_difficulty(self, obj):
        payload = obj.question_asset.payload
        return payload.get("difficulty", "medium") if isinstance(payload, dict) else "medium"

    def _submission_summary(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated or not obj.coding_problem_id:
            return {'count': 0, 'score': None, 'accepted': 0}
        if not hasattr(self, '_submission_summaries'):
            self._submission_summaries = {}
        key = (obj.contest_id, request.user.pk)
        if key not in self._submission_summaries:
            from apps.submissions.models import Submission
            from django.db.models import Count, Max, Q, OuterRef, Subquery

            contest = self.context.get('contest') or obj.contest
            records = Submission.objects
            if request.GET.get("rehearsal") == "1" and can_manage_contest(request.user, contest):
                records = Submission.all_records.filter(is_rehearsal=True)
            mine = records.filter(contest_id=obj.contest_id, user=request.user)
            rows = mine.values('problem_id').annotate(
                count=Count('id'), score=Max('score'),
                accepted=Count('id', filter=Q(status='AC')),
                latest_status=Subquery(mine.filter(
                    problem_id=OuterRef('problem_id'),
                ).order_by('-created_at', '-id').values('status')[:1]),
            )
            if contest.individual_duration_minutes:
                rows = rows.annotate(
                    unfinished=Count('id', filter=Q(status__in=Submission.UNFINISHED_STATUSES))
                )
            self._submission_summaries[key] = {row['problem_id']: row for row in rows}
        return self._submission_summaries[key].get(
            obj.coding_problem_id, {'count': 0, 'score': 0, 'accepted': 0}
        )

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_user_status(self, obj):
        summary = self._submission_summary(obj)
        if summary.get('unfinished'):
            return 'judging'
        if summary['accepted']:
            return 'AC'
        return summary.get('latest_status') if summary['count'] else None

    @extend_schema_field(serializers.FloatField(allow_null=True))
    def get_user_score(self, obj):
        summary = self._submission_summary(obj)
        if summary.get('unfinished'):
            return None
        score = summary['score']
        return float(score) if score is not None else None

    @extend_schema_field(serializers.IntegerField())
    def get_submission_count(self, obj):
        return self._submission_summary(obj)['count']

    @extend_schema_field(serializers.IntegerField())
    def get_score(self, obj):
        return obj.score

    @extend_schema_field(serializers.IntegerField())
    def get_max_score(self, obj):
        return obj.score

    @extend_schema_field(serializers.CharField())
    def get_binding_id(self, obj):
        return str(obj.id)

    @extend_schema_field(serializers.BooleanField())
    def get_in_question_bank(self, obj):
        # Prefer the annotated value (O(1)) over a per-row query.
        if hasattr(obj, '_in_question_bank'):
            return obj._in_question_bank
        if not obj.question_asset_id:
            return False
        from apps.question_bank.models import QuestionBankMembership
        return QuestionBankMembership.objects.filter(
            question_asset_id=obj.question_asset_id,
        ).exists()


class ExamQuestionTranslationMixin:
    """Adds the question's source language and its current translations."""

    def to_representation(self, instance):
        from ..services.question_translations import paper_fields, translation_data

        data = super().to_representation(instance)
        if "binding_id" not in data:
            return data
        binding = getattr(instance, "question_binding", None)
        data.update(translation_data(binding, paper_fields(instance)))
        return data


class ExamQuestionStudentSerializer(ExamQuestionTranslationMixin, serializers.ModelSerializer):
    """
    Read-only serializer for students — hides correct_answer.
    """

    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.UUIDField(source='question_binding.id', read_only=True, allow_null=True)
    group_id = serializers.UUIDField(source='group.id', read_only=True, allow_null=True)
    expand_question_numbers = serializers.BooleanField(source='contest.expand_question_numbers', read_only=True, default=False)

    class Meta:
        model = ExamQuestion
        fields = [
            'id',
            'contest',
            'question_type',
            'prompt',
            'options',
            'score',
            'score_policy',
            'score_policy_config',
            'order',
            'group_id',
            'expand_question_numbers',
            'order_in_group',
            'answer_format',
            'question_asset_id',
            'binding_id',
        ]
        read_only_fields = fields


class ExamQuestionSerializer(SourceBankMixin, ExamQuestionTranslationMixin, serializers.ModelSerializer):
    """
    Serializer for paper-style exam questions (admin/teacher).
    """
    grading_prompt = serializers.SerializerMethodField()
    source_bank = serializers.SerializerMethodField()
    source_question_id = serializers.UUIDField(read_only=True)
    source_mode = serializers.CharField(read_only=True)
    question_asset_id = serializers.UUIDField(source='question_asset.id', read_only=True)
    binding_id = serializers.UUIDField(source='question_binding.id', read_only=True, allow_null=True)
    group_id = serializers.UUIDField(required=False, allow_null=True)
    expand_question_numbers = serializers.BooleanField(source='contest.expand_question_numbers', read_only=True, default=False)
    effective_max_score = serializers.SerializerMethodField()
    existing_grades_action = serializers.ChoiceField(
        choices=("regrade", "keep", "mark_pending"),
        required=False,
        write_only=True,
    )

    class Meta:
        model = ExamQuestion
        fields = [
            'id',
            'contest',
            'question_type',
            'prompt',
            'grading_prompt',
            'options',
            'correct_answer',
            'reference_answer_document',
            'explanation',
            'explanation_document',
            'score',
            'score_policy',
            'score_policy_config',
            'effective_max_score',
            'existing_grades_action',
            'order',
            'group_id',
            'expand_question_numbers',
            'order_in_group',
            'answer_format',
            'source_bank',
            'source_question_id',
            'source_mode',
            'question_asset_id',
            'binding_id',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['contest', 'created_at', 'updated_at']

    def get_grading_prompt(self, obj) -> str:
        return question_prompt_with_context(obj)

    def get_effective_max_score(self, obj):
        """Post-redistribution effective max score for this question."""
        effective_map = self.context.get('effective_max_scores')
        if effective_map and obj.id in effective_map:
            return round(effective_map[obj.id], 2)
        return float(obj.score)

    def validate_options(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('options must be an array')
        if not all(isinstance(item, str) and item.strip() for item in value):
            raise serializers.ValidationError('options must contain non-empty strings')
        return [item.strip() for item in value]

    def validate_score(self, value):
        if value <= 0:
            raise serializers.ValidationError('score must be greater than 0')
        return value

    def validate_answer_format(self, value):
        if value not in ExamQuestionAnswerFormat.values:
            raise serializers.ValidationError('invalid answer_format')
        return value

    def validate_reference_answer_document(self, value):
        if value is None:
            return None
        return validate_open_answer_document(value)

    def validate_explanation_document(self, value):
        if value is None:
            return None
        return validate_open_answer_document(value)

    def validate(self, attrs):
        question_type = attrs.get('question_type') or getattr(self.instance, 'question_type', None)
        options = attrs.get('options')
        correct_answer = attrs.get('correct_answer')
        group_id = attrs.get('group_id') if 'group_id' in attrs else getattr(self.instance, 'group_id', None)
        contest = self.context.get('contest') or getattr(self.instance, 'contest', None)
        answer_format = attrs.get('answer_format') or getattr(
            self.instance,
            'answer_format',
            ExamQuestionAnswerFormat.PLAIN_TEXT,
        )

        if group_id is not None and contest is not None:
            if not ExamQuestionGroup.objects.filter(id=group_id, contest=contest).exists():
                raise serializers.ValidationError({'group_id': 'group must belong to this contest'})

        if question_type in {ExamQuestionType.SINGLE_CHOICE, ExamQuestionType.MULTIPLE_CHOICE}:
            merged_options = options if options is not None else getattr(self.instance, 'options', [])
            if len(merged_options) < 2:
                raise serializers.ValidationError({'options': 'choice questions require at least 2 options'})

        if question_type == ExamQuestionType.TRUE_FALSE:
            merged_options = options if options is not None else getattr(self.instance, 'options', [])
            if merged_options and len(merged_options) != 2:
                raise serializers.ValidationError({'options': 'true_false should have exactly 2 options when provided'})

        if question_type in {ExamQuestionType.ESSAY, ExamQuestionType.SHORT_ANSWER} and options is not None and len(options) > 0:
            raise serializers.ValidationError({'options': f'{question_type} question should not define options'})

        if (
            answer_format == ExamQuestionAnswerFormat.OPEN_DOCUMENT
            and question_type not in {ExamQuestionType.ESSAY, ExamQuestionType.SHORT_ANSWER}
        ):
            raise serializers.ValidationError({
                'answer_format': 'open_document is only supported for subjective questions'
            })

        if question_type in {ExamQuestionType.TRUE_FALSE, ExamQuestionType.SINGLE_CHOICE, ExamQuestionType.MULTIPLE_CHOICE}:
            merged_answer = correct_answer if 'correct_answer' in attrs else getattr(self.instance, 'correct_answer', None)

            # The answer may stay unset (None) while drafting; publishing warns about it.
            # Only re-check the format when this write touches it, so legacy rows
            # can still change unrelated fields such as score or score_policy.
            if merged_answer is not None and attrs.keys() & {'question_type', 'options', 'correct_answer'}:
                merged_options = options if options is not None else getattr(self.instance, 'options', [])
                error = objective_answer_error(question_type, merged_options, merged_answer)
                if error:
                    raise serializers.ValidationError({'correct_answer': error})

        return attrs


class ExamQuestionGroupSerializer(serializers.ModelSerializer):
    """Serializer for contest-local question groups."""

    total_score = serializers.SerializerMethodField()

    class Meta:
        model = ExamQuestionGroup
        fields = [
            'id',
            'title',
            'shared_stem_markdown',
            'order',
            'total_score',
        ]
        read_only_fields = ['id', 'total_score']

    def get_total_score(self, obj):
        if hasattr(obj, 'total_score_annotated') and obj.total_score_annotated is not None:
            return obj.total_score_annotated
        from ..models import ExamQuestionScorePolicy
        return obj.questions.exclude(
            score_policy=ExamQuestionScorePolicy.EXCLUDED
        ).aggregate(total=Sum('score'))['total'] or 0
