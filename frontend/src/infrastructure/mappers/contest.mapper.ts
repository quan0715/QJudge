import {
  type Contest,
  type ContestDetail,
  type ContestProblemSummary,
  type ScoreboardData,
  type ExamPaper,
  type ExamPaperBlock,
  type ExamPaperSection,
  type ExamQuestion,
  type ExamQuestionAnswerFormat,
  type ExamQuestionGroup,
  type ExamQuestionType,
  type ContestUpdateRequest,
} from "@/core/entities/contest.entity";
import type {
  ContestProblemSummaryDto,
  ContestDto,
  ContestDetailDto,
  ExamPaperBlockDto,
  ExamPaperDto,
  ExamQuestionGroupDto,
  ExamQuestionDto,
  ScoreboardDto,
} from "@/infrastructure/api/dto/contest.dto";

export { mapContestAnticheatConfigDto } from "./contestAnticheat.mapper";
export {
  mapContestParticipantDto,
  mapParticipantDashboardDto,
} from "./contestParticipant.mapper";

function mapContestProblemSummaryDto(
  dto: ContestProblemSummaryDto,
): ContestProblemSummary {
  const resolvedMaxScore = dto.max_score ?? dto.score;
  return {
    id: dto.id?.toString() || "",
    problemId: dto.problem_id?.toString() || "",
    label: dto.label || "",
    title: dto.title || "",
    order: dto.order,
    maxScore: resolvedMaxScore,
    sourceBank: dto.source_bank
      ? {
          id: dto.source_bank.id?.toString() || "",
          name: dto.source_bank.name || "",
        }
      : null,
    sourceQuestionId:
      dto.source_question_id != null ? dto.source_question_id.toString() : null,
    sourceMode: dto.source_mode || "manual",
    userStatus: dto.user_status,
    userScore: dto.user_score,
    submissionCount: dto.submission_count,
    difficulty: dto.difficulty as any,
  };
}

export function mapContestDto(dto: ContestDto): Contest {
  return {
    id: dto.id?.toString() || "",
    name: dto.name || "",
    description: dto.description || "",
    startTime: dto.start_time || "",
    endTime: dto.end_time || "",
    scheduleRevision: dto.schedule_revision,
    individualDurationMinutes: dto.individual_duration_minutes,
    deadlineAt: dto.deadline_at,
    practiceAttemptId: dto.practice_attempt_id,
    retakeId: dto.retake_id,
    status: dto.status || "draft",
    seatingEnabled: !!dto.seating_enabled,
    attendanceCheckEnabled: !!dto.attendance_check_enabled,
    attendancePatrol: !!dto.attendance_patrol,
    attendanceProctorOnly: !!dto.attendance_proctor_only,
    attendancePhotoPolicy: dto.attendance_photo_policy || "room",

    hasJoined: !!dto.has_joined,
    canParticipate: !!dto.can_participate,
    currentUserRole: dto.current_user_role,
    participantCount: dto.participant_count,
  };
}

export function mapContestDetailDto(dto: ContestDetailDto): ContestDetail {
  const contest = mapContestDto(dto);

  return {
    ...contest,
    ...(dto.individual_duration_minutes && dto.server_now && {
      serverTimeOffsetMs: Date.parse(dto.server_now) - Date.now(),
    }),
    assignedStudentIds: dto.assigned_student_ids,
    rules: dto.rules,
    instructionTranslation: dto.instruction_translation && {
      sourceLanguage: dto.instruction_translation.source_language,
      translations: dto.instruction_translation.translations,
    },
    ownerUsername: dto.owner_username || "",
    boundClassroomId: dto.bound_classroom_id?.toString?.() ?? null,
    boundClassroomName: dto.bound_classroom_name?.trim() || null,
    boundClassroomIcon: dto.bound_classroom_icon?.trim() || null,

    contestType: dto.contest_type ?? "coding",
    cheatDetectionEnabled: !!dto.cheat_detection_enabled,
    webcamRequired: !!dto.webcam_required,
    scoreboardVisibleDuringContest: !!dto.scoreboard_visible_during_contest,

    allowMultipleJoins: !!dto.allow_multiple_joins,
    expandQuestionNumbers: !!dto.expand_question_numbers,
    automaticResults: dto.automatic_results,
    resultsPublished: !!dto.results_published,
    hasExamAttempts: !!dto.has_exam_attempts,
    examQuestionsCount: dto.exam_questions_count ?? 0,

    hasStarted: !!dto.has_started,
    startedAt: dto.started_at,
    leftAt: dto.left_at,
    lockedAt: dto.locked_at,
    lockReason: dto.lock_reason,
    submitReason: dto.submit_reason,
    examStatus: dto.exam_status,

    // SSoT computed flags
    isExamMonitored: !!dto.is_exam_monitored,
    requiresFullscreen: !!dto.requires_fullscreen,
    canSubmitExam: !!dto.can_submit_exam,
    attendanceStatus: dto.attendance_status
      ? {
          attendanceRequired: !!dto.attendance_status.attendanceRequired,
          photoPolicy: dto.attendance_status.photoPolicy || "room",
          requiredPhotoKinds: Array.isArray(dto.attendance_status.requiredPhotoKinds)
            ? dto.attendance_status.requiredPhotoKinds.filter(
                (kind) => kind === "room" || kind === "selfie",
              )
            : ["room"],
          checkInStatus: (dto.attendance_status.checkInStatus || "not_required") as any,
          checkOutStatus: (dto.attendance_status.checkOutStatus || "unavailable") as any,
          canCheckIn: !!dto.attendance_status.canCheckIn,
          canStartExam: !!dto.attendance_status.canStartExam,
          canCheckOut: !!dto.attendance_status.canCheckOut,
        }
      : undefined,

    permissions: {
      canSwitchView: !!dto.permissions?.can_switch_view,
      canEditContest: !!dto.permissions?.can_edit_contest,
      canEditAudience: dto.permissions?.can_edit_audience,
      canPruneAudience: dto.permissions?.can_prune_audience,
      canChangeTiming: !!dto.permissions?.can_change_timing,
      canToggleStatus: !!dto.permissions?.can_toggle_status,
      canDeleteContest: !!dto.permissions?.can_delete_contest,
      canPublishProblems: !!dto.permissions?.can_publish_problems,
      canViewAllSubmissions: !!dto.permissions?.can_view_all_submissions,
      canViewFullScoreboard: !!dto.permissions?.can_view_full_scoreboard,
      canManageClarifications: !!dto.permissions?.can_manage_clarifications,
    },

    problems: Array.isArray(dto.problems)
      ? dto.problems.map(mapContestProblemSummaryDto)
      : [],
  };
}

export function mapScoreboardDto(dto: ScoreboardDto): ScoreboardData {
  const standings = dto.standings || dto.rows || [];

  return {
    contestId: dto.contest?.id?.toString() || "",
    contestName: dto.contest?.name || "",
    problems: Array.isArray(dto.problems)
      ? dto.problems.map((p: any) => ({
          id: p.id?.toString() || p.problem_id?.toString() || "",
          label: p.label,
          problemId: p.id?.toString() || p.problem_id?.toString(),
          title: p.title,
          order: p.order,
          score: p.score,
        }))
      : [],
    rows: Array.isArray(standings)
      ? standings.map((s: any) => ({
          rank: s.rank || 0,
          user: s.user || { id: 0, username: "Unknown" },
          userId: s.user?.id?.toString() || "",
          anonymousName: s.anonymous_name,
          avatarSeed: s.avatar_seed,
          displayName: s.anonymous_name || s.display_name || s.user?.username || "",
          solvedCount: s.solved || s.solved_count || 0,
          totalScore: s.total_score || 0,
          penalty: s.time || 0,
          problems: s.problems || {},
        }))
      : [],
  };
}

const ANSWER_FORMATS = new Set<ExamQuestionAnswerFormat>([
  "plain_text",
  "markdown",
  "markdown_math",
  "open_document",
]);

function mapAnswerFormat(value?: string): ExamQuestionAnswerFormat {
  return value && ANSWER_FORMATS.has(value as ExamQuestionAnswerFormat)
    ? (value as ExamQuestionAnswerFormat)
    : "plain_text";
}

export function mapExamQuestionGroupDto(
  dto: ExamQuestionGroupDto,
): ExamQuestionGroup {
  return {
    id: dto.id?.toString() || "",
    contestId: dto.contest?.toString() || "",
    title: dto.title || "",
    sharedStemMarkdown: dto.shared_stem_markdown || "",
    order: Number(dto.order || 0),
    totalScore: Number(dto.total_score || 0),
    createdAt: dto.created_at || "",
    updatedAt: dto.updated_at || "",
  };
}

export function mapExamQuestionDto(dto: ExamQuestionDto): ExamQuestion {
  return {
    id: dto.id?.toString() || "",
    contestId: dto.contest?.toString() || "",
    questionType: (dto.question_type || "essay") as ExamQuestionType,
    prompt: dto.prompt || "",
    gradingPrompt: dto.grading_prompt,
    sourceLanguage: dto.source_language,
    translations: dto.translations,
    options: Array.isArray(dto.options)
      ? dto.options.map((item: unknown) => String(item))
      : [],
    correctAnswer: dto.correct_answer,
    referenceAnswerDocument: dto.reference_answer_document ?? null,
    explanation: dto.explanation || "",
    explanationDocument: dto.explanation_document ?? null,
    score: Number(dto.score || 0),
    effectiveMaxScore: dto.effective_max_score != null
      ? Number(dto.effective_max_score)
      : undefined,
    scorePolicy: dto.score_policy || "normal",
    scorePolicyConfig: dto.score_policy_config
      ? { redistributeTo: dto.score_policy_config.redistribute_to ?? [] }
      : undefined,
    order: Number(dto.order || 0),
    groupId: dto.group_id != null ? dto.group_id.toString() : null,
    expandQuestionNumbers: dto.expand_question_numbers ?? false,
    orderInGroup:
      typeof dto.order_in_group === "number" ? dto.order_in_group : null,
    answerFormat: mapAnswerFormat(dto.answer_format),
    sourceBank: dto.source_bank
      ? {
          id: dto.source_bank.id?.toString() || "",
          name: dto.source_bank.name || "",
        }
      : null,
    sourceQuestionId:
      dto.source_question_id != null ? dto.source_question_id.toString() : null,
    sourceMode: dto.source_mode || "manual",
    createdAt: dto.created_at || "",
    updatedAt: dto.updated_at || "",
  };
}

export function buildExamPaperSections(
  questions: ExamQuestion[],
  groups: ExamQuestionGroup[],
): ExamPaperSection[] {
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const sortedQuestions = [...questions].sort((a, b) => a.order - b.order);
  const sections: ExamPaperSection[] = [];

  for (const question of sortedQuestions) {
    const group = question.groupId ? groupsById.get(question.groupId) : null;
    if (!group) {
      sections.push({ kind: "flat", item: question });
      continue;
    }

    const previous = sections[sections.length - 1];
    if (previous?.kind === "group" && previous.group.id === group.id) {
      previous.items.push(question);
    } else {
      sections.push({ kind: "group", group, items: [question] });
    }
  }

  return sections;
}

export function buildExamPaperBlocks(
  questions: ExamQuestion[],
  groups: ExamQuestionGroup[],
): ExamPaperBlock[] {
  return buildExamPaperSections(questions, groups).map((section) => {
    if (section.kind === "flat") {
      return {
        kind: "question",
        id: section.item.id,
        question: section.item,
      };
    }
    return {
      kind: "group",
      id: section.group.id,
      group: section.group,
      children: section.items,
    };
  });
}

export function mapExamPaperBlockDto(dto: ExamPaperBlockDto): ExamPaperBlock | null {
  if (dto.kind === "question") {
    const question = dto.question ? mapExamQuestionDto(dto.question) : null;
    if (!question) return null;
    return {
      kind: "question",
      id: dto.id?.toString() || question.id,
      question,
    };
  }

  if (dto.kind === "group") {
    const group = dto.group ? mapExamQuestionGroupDto(dto.group) : null;
    if (!group) return null;
    return {
      kind: "group",
      id: dto.id?.toString() || group.id,
      group,
      children: Array.isArray(dto.children)
        ? dto.children.map(mapExamQuestionDto)
        : [],
    };
  }

  return null;
}

export function mapExamPaperDto(dto: ExamPaperDto): ExamPaper {
  const groups = Array.isArray(dto.groups)
    ? dto.groups.map(mapExamQuestionGroupDto)
    : [];
  const questions = Array.isArray(dto.questions)
    ? dto.questions.map(mapExamQuestionDto)
    : [];
  const sections = buildExamPaperSections(questions, groups);
  const blocks = Array.isArray(dto.blocks)
    ? dto.blocks
        .map(mapExamPaperBlockDto)
        .filter((block): block is ExamPaperBlock => block !== null)
    : buildExamPaperBlocks(questions, groups);

  return {
    questions,
    groups,
    expandQuestionNumbers: dto.expand_question_numbers ?? false,
    sections,
    blocks,
  };
}

export function mapContestUpdateRequestToDto(
  request: ContestUpdateRequest,
): any {
  const dto: any = {
    name: request.name,
    description: request.description,
    expected_assigned_student_ids: request.expectedAssignedStudentIds,
    assigned_student_ids: request.assignedStudentIds,
    rules: request.rules,
    start_time: request.startTime,
    end_time: request.endTime,
    expected_schedule_revision: request.expectedScheduleRevision,
    individual_duration_minutes: request.individualDurationMinutes,
    status: request.status,
    seating_enabled: request.seatingEnabled,
    attendance_check_enabled: request.attendanceCheckEnabled,
    attendance_patrol: request.attendancePatrol,
    attendance_proctor_only: request.attendanceProctorOnly,
    attendance_photo_policy: request.attendancePhotoPolicy,
    cheat_detection_enabled: request.cheatDetectionEnabled,
    webcam_required: request.webcamRequired,
    scoreboard_visible_during_contest: request.scoreboardVisibleDuringContest,
    allow_multiple_joins: request.allowMultipleJoins,
    expand_question_numbers: request.expandQuestionNumbers,
    results_published: request.resultsPublished,
  };
  // Strip undefined keys so PATCH only sends changed fields
  Object.keys(dto).forEach((k) => {
    if (dto[k] === undefined) delete dto[k];
  });
  return dto;
}
