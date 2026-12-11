"""
Serializers for classrooms.
"""
from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.db.models import Count, Q

from .models import Classroom, ClassroomMember, ClassroomContest, ClassroomAnnouncement
from apps.contests.models import ContestParticipant, ExamStatus
from apps.contests.services.participation import roster_user_ids
from .permissions import CLASSROOM_MANAGER_ROLES, get_user_role_in_classroom

User = get_user_model()


class ClassroomListSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source='owner.username', read_only=True)
    member_count = serializers.SerializerMethodField()
    current_user_role = serializers.SerializerMethodField()

    class Meta:
        model = Classroom
        fields = [
            'id', 'uuid', 'name', 'description', 'owner_username',
            'member_count', 'is_archived', 'current_user_role',
            'icon', 'cover_url', 'created_at',
        ]

    def get_member_count(self, obj):
        return obj.memberships.exclude(user_id=obj.owner_id).count()

    def get_current_user_role(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        return get_user_role_in_classroom(request.user, obj)


class ClassroomMemberSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = ClassroomMember
        fields = ['user_id', 'username', 'email', 'avatar_url', 'role', 'joined_at']

    def get_avatar_url(self, obj):
        try:
            profile = obj.user.profile
        except User.profile.RelatedObjectDoesNotExist:
            return ''
        return profile.avatar_url or ''


class BoundContestSerializer(serializers.ModelSerializer):
    contest_id = serializers.UUIDField(source='contest.id', read_only=True)
    contest_name = serializers.CharField(source='contest.name', read_only=True)
    contest_description = serializers.CharField(source='contest.description', read_only=True)
    contest_status = serializers.CharField(source='contest.status', read_only=True)
    attendance_check_enabled = serializers.BooleanField(source='contest.attendance_check_enabled', read_only=True)
    contest_type = serializers.CharField(source='contest.contest_type', read_only=True)
    contest_start_time = serializers.DateTimeField(source='contest.start_time', read_only=True)
    contest_end_time = serializers.DateTimeField(source='contest.end_time', read_only=True)
    individual_duration_minutes = serializers.IntegerField(source="contest.individual_duration_minutes", read_only=True)
    candidate_end = serializers.SerializerMethodField()

    def get_candidate_end(self, obj):
        starts = self.context.get("candidate_starts")
        if starts is not None and obj.contest.individual_duration_minutes:
            return obj.contest.candidate_deadline(starts.get(obj.contest_id))
        return None

    contest_owner_username = serializers.CharField(source='contest.owner.username', read_only=True)
    results_published = serializers.BooleanField(source='contest.results_published', read_only=True)
    participant_count = serializers.SerializerMethodField()
    submitted_count = serializers.SerializerMethodField()

    class Meta:
        model = ClassroomContest
        fields = [
            'contest_id',
            'contest_name',
            'contest_description',
            'contest_status',
            'attendance_check_enabled',
            'contest_type',
            'contest_start_time',
            'contest_end_time',
            'individual_duration_minutes',
            'candidate_end',
            'contest_owner_username',
            'results_published',
            'participant_count',
            'submitted_count',
            'bound_at',
        ]

    def get_participant_count(self, obj):
        """Same roster size the contest page shows."""
        counts = self.context.get('participant_counts')
        if counts is not None and obj.contest_id in counts:
            return counts[obj.contest_id]
        return len(roster_user_ids(obj.contest))

    def get_submitted_count(self, obj):
        """Submitted participants, shown to classroom managers only."""
        if not self.context.get('include_submitted_count'):
            return None
        counts = self.context.get('submitted_counts')
        if counts is not None:
            return counts.get(obj.contest_id, 0)
        return ContestParticipant.objects.filter(
            contest=obj.contest, exam_status=ExamStatus.SUBMITTED
        ).count()


class ClassroomAnnouncementSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(
        source='created_by.username', read_only=True, default=None
    )

    class Meta:
        model = ClassroomAnnouncement
        fields = [
            'id', 'title', 'content', 'is_pinned',
            'created_by_username', 'created_at', 'updated_at',
        ]


class ClassroomAnnouncementWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClassroomAnnouncement
        fields = ['title', 'content', 'is_pinned']


class ClassroomDetailSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source='owner.username', read_only=True)
    member_count = serializers.SerializerMethodField()
    current_user_role = serializers.SerializerMethodField()
    members = serializers.SerializerMethodField()
    contests = serializers.SerializerMethodField()
    invite_code = serializers.SerializerMethodField()
    announcements = serializers.SerializerMethodField()

    class Meta:
        model = Classroom
        fields = [
            'id', 'uuid', 'name', 'description', 'owner_username',
            'member_count', 'is_archived', 'invite_code', 'invite_code_enabled',
            'current_user_role', 'icon', 'cover_url', 'members', 'contests',
            'announcements', 'created_at', 'updated_at',
        ]

    def get_member_count(self, obj):
        return obj.memberships.exclude(user_id=obj.owner_id).count()

    def get_current_user_role(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        return get_user_role_in_classroom(request.user, obj)

    def get_invite_code(self, obj):
        """Only visible to classroom managers (or platform admin)."""
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return None
        role = get_user_role_in_classroom(request.user, obj)
        if role in CLASSROOM_MANAGER_ROLES:
            return obj.invite_code
        return None

    def get_members(self, obj):
        return ClassroomMemberSerializer(
            obj.memberships.select_related('user', 'user__profile').exclude(user_id=obj.owner_id),
            many=True
        ).data

    def get_contests(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        role = get_user_role_in_classroom(user, obj) if user and user.is_authenticated else None
        include_submitted = role in CLASSROOM_MANAGER_ROLES
        bindings_qs = obj.classroom_contests.select_related('contest', 'contest__owner')
        if not include_submitted:
            bindings_qs = bindings_qs.filter(contest__status='published')
        bindings = list(bindings_qs)
        contest_ids = [binding.contest_id for binding in bindings]
        candidate_starts = {}
        participant_counts = {}
        submitted_counts = {}
        if contest_ids:
            staff_ids = {obj.owner_id} | set(
                obj.memberships.filter(role='ta').values_list('user_id', flat=True)
            )
            classroom_student_ids = set(
                obj.memberships.exclude(user_id__in=staff_ids)
                .exclude(user__is_staff=True)
                .exclude(user__is_superuser=True)
                .values_list('user_id', flat=True)
            )
            primary_classroom_by_contest = {}
            for contest_id, classroom_id in (
                ClassroomContest.objects.filter(contest_id__in=contest_ids)
                .order_by('contest_id', 'bound_at')
                .values_list('contest_id', 'classroom_id')
            ):
                primary_classroom_by_contest.setdefault(contest_id, classroom_id)

            attempted_by_contest = {}
            for contest_id, user_id, started_at in (
                ContestParticipant.objects.filter(contest_id__in=contest_ids)
                .filter(Q(started_at__isnull=False) | ~Q(exam_status=ExamStatus.NOT_STARTED))
                .values_list('contest_id', 'user_id', 'started_at')
            ):
                if user and user.pk == user_id:
                    candidate_starts[contest_id] = started_at
                attempted_by_contest.setdefault(contest_id, set()).add(user_id)

            for binding in bindings:
                c_id = binding.contest_id
                if primary_classroom_by_contest.get(c_id) == obj.id:
                    participant_counts[c_id] = len(
                        classroom_student_ids | attempted_by_contest.get(c_id, set())
                    )
                else:
                    participant_counts[c_id] = len(roster_user_ids(binding.contest))

            if include_submitted:
                submitted_counts = {
                    row['contest_id']: row['count']
                    for row in ContestParticipant.objects.filter(
                        contest_id__in=contest_ids,
                        exam_status=ExamStatus.SUBMITTED,
                    )
                    .values('contest_id')
                    .annotate(count=Count('id'))
                }

        return BoundContestSerializer(
            bindings,
            many=True,
            context={
                'candidate_starts': None if include_submitted else candidate_starts,
                'include_submitted_count': include_submitted,
                'participant_counts': participant_counts,
                'submitted_counts': submitted_counts,
            },
        ).data

    def get_announcements(self, obj):
        return ClassroomAnnouncementSerializer(
            obj.announcements.select_related('created_by'), many=True
        ).data


class ClassroomCreateUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Classroom
        fields = ['name', 'description', 'invite_code_enabled', 'icon', 'cover_url']

    def create(self, validated_data):
        from .services import generate_invite_code
        request = self.context.get('request')
        validated_data['owner'] = request.user
        validated_data['invite_code'] = generate_invite_code()
        return super().create(validated_data)


class AddMembersSerializer(serializers.Serializer):
    usernames = serializers.ListField(
        child=serializers.CharField(max_length=254),
        allow_empty=False,
    )
    role = serializers.ChoiceField(
        choices=['student', 'ta'],
        default='student',
    )


class UpdateMemberRoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=['student', 'ta'])


class CreateClassroomContestSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    description = serializers.CharField(required=False, allow_blank=True, default='')
    contest_type = serializers.ChoiceField(choices=['coding', 'paper_exam'])
    start_time = serializers.DateTimeField(required=False, allow_null=True)
    end_time = serializers.DateTimeField(required=False, allow_null=True)
    individual_duration_minutes = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    attendance_check_enabled = serializers.BooleanField(required=False, default=False)
    cheat_detection_enabled = serializers.BooleanField(required=False, default=False)
    allow_multiple_joins = serializers.BooleanField(required=False, default=False)
    results_published = serializers.BooleanField(required=False, default=False)

    def to_internal_value(self, data):
        legacy_errors = {
            field: "Contest password access was removed. Use attendance_check_enabled."
            for field in ("requires_password", "password")
            if field in data
        }
        if legacy_errors:
            raise serializers.ValidationError(legacy_errors)
        return super().to_internal_value(data)

    def validate(self, attrs):
        from apps.contests.services.exam_validation import validate_individual_schedule
        validate_individual_schedule(attrs)
        start_time = attrs.get('start_time')
        end_time = attrs.get('end_time')
        if start_time and end_time and end_time <= start_time:
            raise serializers.ValidationError({'end_time': 'End time must be after start time.'})

        return attrs
