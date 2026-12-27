"""Roster, activity and announcements."""
from rest_framework import serializers

from apps.users.serializers import EmbeddedUserSerializer

from ..models import ContestParticipant, ContestAnnouncement, ContestActivity


class ContestActivitySerializer(serializers.ModelSerializer):
    """Serializer for contest activities."""
    username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = ContestActivity
        fields = ['id', 'user', 'username', 'action_type', 'details', 'created_at']
        read_only_fields = ['id', 'user', 'created_at']


class ContestParticipantSerializer(serializers.ModelSerializer):
    """
    Serializer for contest participants (for standings/scoreboard).
    """
    user = EmbeddedUserSerializer(read_only=True)
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    display_name = serializers.SerializerMethodField()
    account_role = serializers.CharField(source='user.role', read_only=True)
    auth_provider = serializers.CharField(source='user.auth_provider', read_only=True)
    total_score = serializers.SerializerMethodField()
    connection_status = serializers.SerializerMethodField()
    last_checkpoint_at = serializers.SerializerMethodField()
    live_monitoring_online = serializers.SerializerMethodField()
    check_out_state = serializers.CharField(read_only=True)
    has_patrol_record = serializers.BooleanField(read_only=True, default=False)
    patrol_event_id = serializers.CharField(read_only=True, allow_null=True)
    check_in_state = serializers.CharField(read_only=True)
    live_monitoring_sources = serializers.SerializerMethodField()
    live_monitoring_status = serializers.SerializerMethodField()

    class Meta:
        model = ContestParticipant
        fields = [
            'user_id', 'username', 'user', 'total_score',
            'joined_at', 'exam_status', 'patrol_event_id', 'has_patrol_record', 'check_in_state', 'check_out_state',
            'lock_reason', 'violation_count', 'submit_reason',
            'display_name', 'account_role', 'auth_provider',
            'connection_status', 'last_checkpoint_at', 'live_monitoring_online', 'live_monitoring_sources',
            'live_monitoring_status',
        ]

    def _get_last_checkpoint(self, obj):
        if hasattr(obj, '_last_checkpoint_cached'):
            return obj._last_checkpoint_cached
        from apps.contests.services.integrity_presence import get_last_checkpoint

        obj._last_checkpoint_cached = get_last_checkpoint(obj.contest_id, obj.user_id)
        return obj._last_checkpoint_cached

    def _get_live_snapshot(self):
        snapshot = self.context.get('live_monitoring_snapshot')
        return snapshot if isinstance(snapshot, dict) else None

    def _get_live_target(self, obj):
        from apps.contests.services.live_monitoring_presence import target_for_user

        return target_for_user(self._get_live_snapshot(), obj.user_id)

    def _get_live_status(self):
        from apps.contests.services.live_monitoring_presence import live_monitoring_status

        return live_monitoring_status(self._get_live_snapshot())

    def get_connection_status(self, obj):
        if self.get_live_monitoring_online(obj):
            return 'live'
        if self._get_last_checkpoint(obj):
            return 'online'
        return 'offline'

    def get_last_checkpoint_at(self, obj):
        return self._get_last_checkpoint(obj)

    def get_live_monitoring_online(self, obj):
        target = self._get_live_target(obj)
        return self._get_live_status() == 'available' and bool(
            target and target.get('sources')
        )

    def get_live_monitoring_sources(self, obj):
        if self._get_live_status() != 'available':
            return []
        target = self._get_live_target(obj)
        if not isinstance(target, dict) or not isinstance(target.get('sources'), list):
            return []
        return [
            source for source in target['sources']
            if source in ('screen_share', 'webcam')
        ]

    def get_live_monitoring_status(self, obj):
        return self._get_live_status()

    def get_total_score(self, obj):
        # The participants endpoint computes totals for the entire roster in one pass.
        return float(obj.total_score_annotated or 0)

    def get_display_name(self, obj):
        profile = getattr(obj.user, 'profile', None)
        return getattr(profile, 'display_name', '') or ""


class ContestAnnouncementSerializer(serializers.ModelSerializer):
    """
    Serializer for contest announcements.
    """
    created_by = EmbeddedUserSerializer(read_only=True)

    class Meta:
        model = ContestAnnouncement
        fields = ['id', 'title', 'content', 'created_by', 'created_at', 'updated_at']
