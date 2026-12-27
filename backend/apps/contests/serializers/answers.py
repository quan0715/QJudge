"""Student submissions and staff grading."""
from rest_framework import serializers

from ..models import ExamAnswer
from ..services.question_context import question_prompt_with_context


MAX_SUBJECTIVE_ANSWER_TEXT_BYTES = 32 * 1024


class ExamAnswerSerializer(serializers.ModelSerializer):
    """Read serializer for exam answers (student view)."""
    question_id = serializers.UUIDField(source='question.id', read_only=True)

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'answer',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ExamAnswerDetailSerializer(serializers.ModelSerializer):
    """Read serializer with grading info (for results / TA view)."""
    question_id = serializers.UUIDField(source='question.id', read_only=True)
    question_prompt = serializers.SerializerMethodField()
    question_type = serializers.SerializerMethodField()
    question_explanation = serializers.SerializerMethodField()
    max_score = serializers.SerializerMethodField()
    question_options = serializers.SerializerMethodField()
    graded_by_username = serializers.CharField(
        source='graded_by.username', read_only=True, default=None
    )
    participant_user_id = serializers.SerializerMethodField()
    participant_username = serializers.SerializerMethodField()
    participant_display_name = serializers.SerializerMethodField()

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'question_prompt', 'question_type',
            'question_options', 'question_explanation', 'max_score',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at',
            'participant_user_id', 'participant_username', 'participant_display_name',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields

    def get_question_prompt(self, obj):
        return question_prompt_with_context(obj.question)

    def get_question_type(self, obj):
        return obj.question.question_type

    def get_question_explanation(self, obj):
        return obj.question.explanation

    def get_max_score(self, obj):
        return obj.question.score

    def get_question_options(self, obj):
        return obj.question.options

    def get_participant_user_id(self, obj):
        return obj.participant.user_id

    def get_participant_username(self, obj):
        return obj.participant.user.username

    def get_participant_display_name(self, obj):
        profile = getattr(obj.participant.user, 'profile', None)
        return getattr(profile, 'display_name', '') or ""


class ExamResultSerializer(ExamAnswerDetailSerializer):
    """A student's own published result row: their answer and its grading.

    No explanation or answer key, and no participant fields (it is always the
    requester's own row).
    """

    class Meta(ExamAnswerDetailSerializer.Meta):
        fields = [
            'id', 'question_id', 'question_prompt', 'question_type', 'max_score',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ExamAnswerGradingSerializer(ExamAnswerDetailSerializer):
    """Slim serializer for grading screens.

    Drops redundant per-row duplicates (question_prompt/type/options/explanation/
    max_score and participant_username/display_name). Consumers
    should join question info via GET /exam-questions/ and participant info via
    contest participants list — both are O(题数) / O(学生数) rather than
    O(answers)."""

    # This projection deliberately skips the question join. Use the stored FK.
    question_id = serializers.ReadOnlyField()
    is_ai_graded = serializers.BooleanField(read_only=True)

    class Meta:
        model = ExamAnswer
        fields = [
            'id', 'question_id', 'participant_user_id',
            'answer', 'is_correct', 'score', 'feedback',
            'graded_by_username', 'graded_at', 'is_ai_graded',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ExamAnswerSubmitSerializer(serializers.Serializer):
    """Serializer for submitting/updating a single answer."""
    question_id = serializers.UUIDField()
    answer = serializers.JSONField()

    def validate_answer(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('answer must be a JSON object')
        text = value.get('text')
        if isinstance(text, str) and len(text.encode('utf-8')) > MAX_SUBJECTIVE_ANSWER_TEXT_BYTES:
            raise serializers.ValidationError('answer text exceeds 32 KB')
        return value


class ExamAnswerGradeSerializer(serializers.Serializer):
    """Serializer for TA grading a single answer.

    Pass the answer's question as ``question`` in the context to also reject
    scores above its maximum.
    """
    score = serializers.DecimalField(max_digits=6, decimal_places=2)
    feedback = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_score(self, value):
        if value < 0:
            raise serializers.ValidationError('score must be >= 0')
        question = self.context.get('question')
        if question is not None and value > question.score:
            raise serializers.ValidationError(f'score must be <= {question.score}, the maximum of this question')
        return value
