from django.contrib import admin
from .models import Classroom, ClassroomMember, ClassroomContest


class ClassroomMemberInline(admin.TabularInline):
    model = ClassroomMember
    extra = 0
    # Membership writes go through the classroom service and its teacher checks.
    readonly_fields = ['user', 'role', 'joined_at']
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class ClassroomContestInline(admin.TabularInline):
    model = ClassroomContest
    extra = 0
    readonly_fields = ['bound_at']


@admin.register(Classroom)
class ClassroomAdmin(admin.ModelAdmin):
    list_display = ['name', 'owner', 'invite_code', 'is_archived', 'created_at']
    list_filter = ['is_archived']
    search_fields = ['name', 'description']
    inlines = [ClassroomMemberInline, ClassroomContestInline]

    def get_readonly_fields(self, request, obj=None):
        return ['owner'] if obj else []
