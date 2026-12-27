"""Exam events and evidence upload contracts."""
from rest_framework import serializers

from ..services import integrity_event_projection as projection
from ..models import ExamEvent, ExamEvidenceFrame


class ExamEventSerializer(serializers.ModelSerializer):
    """
    Serializer for exam events.
    """
    user_username = serializers.CharField(source='user.username', read_only=True)
    evidence_status = serializers.SerializerMethodField()
    evidence_sources = serializers.SerializerMethodField()
    occurred_at = serializers.SerializerMethodField()
    priority = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    penalized = serializers.SerializerMethodField()

    def _evidence_summary(self, obj):
        from apps.contests.services.integrity_evidence import evidence_status_for_event

        lookup = self.context.get("evidence_status_by_event")
        if type(lookup) is dict and obj.id in lookup:
            return lookup[obj.id]
        if not hasattr(obj, "_integrity_evidence_summary"):
            obj._integrity_evidence_summary = evidence_status_for_event(obj)
        return obj._integrity_evidence_summary

    def get_evidence_status(self, obj):
        return self._evidence_summary(obj)["evidence_status"]

    def get_evidence_sources(self, obj):
        return self._evidence_summary(obj)["evidence_sources"]

    def get_occurred_at(self, obj):
        return projection.event_occurred_at(obj)

    def get_priority(self, obj):
        return projection.event_priority(obj)

    def get_category(self, obj):
        return projection.priority_category(projection.event_priority(obj))

    def get_penalized(self, obj):
        return projection.event_penalized(obj)

    class Meta:
        model = ExamEvent
        fields = [
            'id',
            'contest',
            'user',
            'user_username',
            'event_type',
            'incident_id',
            'client_occurred_at_ms',
            'occurred_at',
            'metadata',
            'evidence_status',
            'evidence_sources',
            'priority',
            'category',
            'penalized',
            'created_at',
        ]
        read_only_fields = ['created_at', 'user_username']


class EvidenceUploadIntentFrameSerializer(serializers.Serializer):
    client_captured_at_ms = serializers.IntegerField(min_value=0)
    seq = serializers.IntegerField(min_value=1)


class EvidenceUploadIntentSerializer(serializers.Serializer):
    event_id = serializers.IntegerField(min_value=1)
    evidence_cluster_id = serializers.CharField(required=False, allow_blank=True, max_length=64)
    source_module = serializers.ChoiceField(choices=ExamEvidenceFrame.SourceModule.choices)
    evidence_mode = serializers.ChoiceField(
        choices=ExamEvidenceFrame.EvidenceMode.choices,
        default=ExamEvidenceFrame.EvidenceMode.ANCHOR_WINDOW,
    )
    upload_session_id = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Za-z0-9_-]+$",
    )
    frames = EvidenceUploadIntentFrameSerializer(many=True, allow_empty=True, max_length=30)
    unavailable_reason = serializers.CharField(required=False, allow_blank=True, max_length=160)


class EvidenceUploadConfirmItemSerializer(serializers.Serializer):
    evidence_frame_id = serializers.IntegerField(min_value=1)
    object_key = serializers.CharField()
    byte_size = serializers.IntegerField(required=False, min_value=0)
    sha256 = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Fa-f0-9]{64}$|^$",
    )


class EvidenceUploadConfirmSerializer(serializers.Serializer):
    event_id = serializers.IntegerField(required=False, min_value=1)
    upload_session_id = serializers.RegexField(
        required=False,
        allow_blank=True,
        max_length=64,
        regex=r"^[A-Za-z0-9_-]+$",
    )
    frames = EvidenceUploadConfirmItemSerializer(many=True, allow_empty=False, max_length=30)
