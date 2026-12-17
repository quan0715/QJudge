import type {
  Classroom,
  ClassroomDetail,
  ClassroomMember,
  ClassroomAnnouncement,
  BoundContest,
  ClassroomMyResult,
  ClassroomGradebook,
} from "@/core/entities/classroom.entity";
import type {
  ClassroomDto,
  ClassroomDetailDto,
  ClassroomMemberDto,
  ClassroomAnnouncementDto,
  BoundContestDto,
  ClassroomMyResultDto,
  ClassroomGradebookDto,
} from "@/infrastructure/api/dto/classroom.dto";

export function mapClassroomDto(dto: ClassroomDto): Classroom {
  return {
    id: dto.uuid,
    name: dto.name,
    description: dto.description || "",
    ownerUsername: dto.owner_username || "",
    memberCount: dto.member_count || 0,
    isArchived: !!dto.is_archived,
    currentUserRole: dto.current_user_role || null,
    icon: dto.icon || "",
    coverUrl: dto.cover_url || "",
    createdAt: dto.created_at,
  };
}

export function mapClassroomMemberDto(dto: ClassroomMemberDto): ClassroomMember {
  return {
    userId: dto.user_id,
    username: dto.username,
    email: dto.email,
    avatarUrl: dto.avatar_url,
    role: dto.role,
    joinedAt: dto.joined_at,
  };
}

export function mapClassroomAnnouncementDto(dto: ClassroomAnnouncementDto): ClassroomAnnouncement {
  return {
    id: dto.id.toString(),
    title: dto.title,
    content: dto.content,
    isPinned: !!dto.is_pinned,
    createdByUsername: dto.created_by_username || null,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

export function mapBoundContestDto(dto: BoundContestDto): BoundContest {
  return {
    contestId: dto.contest_id,
    contestName: dto.contest_name,
    contestDescription: dto.contest_description,
    contestStatus: dto.contest_status,
    attendanceCheckEnabled: !!dto.attendance_check_enabled,
    contestType: dto.contest_type,
    contestStartTime: dto.contest_start_time,
    contestEndTime: dto.candidate_end ?? dto.contest_end_time,
    individualDurationMinutes: dto.individual_duration_minutes,
    contestOwnerUsername: dto.contest_owner_username,
    automaticResults: dto.automatic_results,
    resultsPublished: !!dto.results_published,
    participantCount: dto.participant_count || 0,
    submittedCount: typeof dto.submitted_count === "number" ? dto.submitted_count : null,
    boundAt: dto.bound_at,
  };
}

export function mapClassroomMyResultDto(dto: ClassroomMyResultDto): ClassroomMyResult {
  return {
    contestId: dto.contest_id,
    submitted: !!dto.submitted,
    judging: dto.judging,
    score: typeof dto.score === "number" ? dto.score : null,
    maxScore: typeof dto.max_score === "number" ? dto.max_score : null,
  };
}

export function mapClassroomDetailDto(dto: ClassroomDetailDto): ClassroomDetail {
  const base = mapClassroomDto(dto);
  return {
    ...base,
    inviteCode: dto.invite_code || null,
    inviteCodeEnabled: !!dto.invite_code_enabled,
    members: Array.isArray(dto.members) ? dto.members.map(mapClassroomMemberDto) : [],
    contests: Array.isArray(dto.contests) ? dto.contests.map(mapBoundContestDto) : [],
    announcements: Array.isArray(dto.announcements) ? dto.announcements.map(mapClassroomAnnouncementDto) : [],
    updatedAt: dto.updated_at,
  };
}

export function mapClassroomGradebookDto(dto: ClassroomGradebookDto): ClassroomGradebook {
  return {
    contests: dto.contests.map((contest) => ({
      id: contest.id,
      name: contest.name,
      contestType: contest.contest_type,
      startTime: contest.start_time,
      assignedStudentIds: contest.assigned_student_ids,
      maxScore: contest.max_score,
    })),
    students: dto.students.map((student) => ({
      userId: student.user_id,
      username: student.username,
      displayName: student.display_name,
      scores: student.scores,
    })),
  };
}
