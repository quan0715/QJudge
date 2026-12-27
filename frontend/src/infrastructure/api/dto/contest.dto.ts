import type { Difficulty } from "@/core/entities/problem.entity";
import type { SubmissionStatus } from "@/core/entities/submission.entity";
import type {
  ScoreboardProblemCell,
  AttendanceCheckInStatus,
  AttendanceCheckOutStatus,
  ContestScopeRole,
  ContestStatus,
  ContestType,
  ExamStatusType,
  ExamQuestionAnswerFormat,
  ExamQuestionScorePolicy,
  OpenAnswerDocument,
} from "@/core/entities/contest.entity";

export interface ContestProblemSummaryDto {
  id?: number | string;
  problem_id?: number | string;
  label?: string;
  title?: string;
  order?: number;
  score?: number;
  max_score?: number;
  source_bank?: {
    id?: number | string;
    name?: string;
  } | null;
  source_question_id?: number | string | null;
  source_mode?: "manual" | "json" | "copy" | "reference";
  user_status?: SubmissionStatus;
  user_score?: number | null;
  submission_count?: number;
  difficulty?: Difficulty;
}

export interface ExamQuestionDto {
  source_language?: string;
  translations?: Record<string, Record<string, string>>;
  grading_prompt?: string;
  id?: number | string;
  contest?: number | string;
  question_type?: string;
  prompt?: string;
  options?: unknown[];
  correct_answer?: unknown;
  reference_answer_document?: OpenAnswerDocument | null;
  explanation?: string;
  explanation_document?: OpenAnswerDocument | null;
  score?: number;
  effective_max_score?: number;
  score_policy?: ExamQuestionScorePolicy;
  score_policy_config?: { redistribute_to?: string[] } | null;
  order?: number;
  group_id?: number | string | null;
  expand_question_numbers?: boolean;
  order_in_group?: number | null;
  answer_format?: ExamQuestionAnswerFormat | string;
  source_bank?: {
    id?: number | string;
    name?: string;
  } | null;
  source_question_id?: number | string | null;
  source_mode?: "manual" | "json" | "copy" | "reference";
  created_at?: string;
  updated_at?: string;
}

export interface ExamQuestionGroupDto {
  id?: number | string;
  contest?: number | string;
  title?: string;
  shared_stem_markdown?: string;
  order?: number;
  total_score?: number;
  created_at?: string;
  updated_at?: string;
}

export interface ExamPaperDto {
  expand_question_numbers?: boolean;
  questions?: ExamQuestionDto[];
  groups?: ExamQuestionGroupDto[];
  blocks?: ExamPaperBlockDto[];
}

export type ExamPaperBlockDto =
  | {
      kind?: "question";
      id?: number | string;
      question?: ExamQuestionDto;
    }
  | {
      kind?: "group";
      id?: number | string;
      group?: ExamQuestionGroupDto;
      children?: ExamQuestionDto[];
    };

export interface ContestDto {
  id: number | string;
  name?: string;
  description?: string;
  start_time?: string;
  end_time?: string;
  schedule_revision?: number;
  individual_duration_minutes?: number | null;
  deadline_at?: string | null;
  practice_attempt_id?: string | null;
  retake_id?: string | null;
  server_now?: string;
  status?: ContestStatus;
  seating_enabled?: boolean;
  attendance_check_enabled?: boolean;
  attendance_patrol?: boolean;
  attendance_proctor_only?: boolean;
  attendance_photo_policy?: "room" | "room_and_selfie";
  has_joined?: boolean;
  can_participate?: boolean;
  current_user_role?: ContestScopeRole;
  participant_count?: number;
}

export interface ContestDetailDto extends ContestDto {
  assigned_student_ids?: number[] | null;
  rules?: string;
  instruction_translation?: {
    source_language?: string;
    translations?: Record<string, Record<string, string>>;
  };
  owner_username?: string;
  bound_classroom_id?: number | string | null;
  bound_classroom_name?: string | null;
  bound_classroom_icon?: string | null;
  contest_type?: ContestType;
  cheat_detection_enabled?: boolean;
  webcam_required?: boolean;
  scoreboard_visible_during_contest?: boolean;
  allow_multiple_joins?: boolean;
  expand_question_numbers?: boolean;
  automatic_results?: boolean;
  results_published?: boolean;
  has_exam_attempts?: boolean;
  exam_questions_count?: number;
  has_started?: boolean;
  started_at?: string;
  left_at?: string;
  locked_at?: string;
  lock_reason?: string;
  submit_reason?: string;
  exam_status?: ExamStatusType;
  is_exam_monitored?: boolean;
  requires_fullscreen?: boolean;
  can_submit_exam?: boolean;
  attendance_status?: {
    attendanceRequired?: boolean;
    photoPolicy?: "room" | "room_and_selfie";
    requiredPhotoKinds?: Array<"room" | "selfie">;
    checkInStatus?: AttendanceCheckInStatus;
    checkOutStatus?: AttendanceCheckOutStatus;
    canCheckIn?: boolean;
    canStartExam?: boolean;
    canCheckOut?: boolean;
  };
  permissions?: {
    can_switch_view?: boolean;
    can_edit_contest?: boolean;
    can_edit_audience?: boolean;
    can_prune_audience?: boolean;
    can_change_timing?: boolean;
    can_toggle_status?: boolean;
    can_delete_contest?: boolean;
    can_publish_problems?: boolean;
    can_view_all_submissions?: boolean;
    can_view_full_scoreboard?: boolean;
  };
  problems?: ContestProblemSummaryDto[];
}

export interface ContestParticipantDto {
  check_out_state?: "missing" | "pending" | "confirmed" | "not_required";
  has_patrol_record?: boolean;
  patrol_event_id?: string | null;
  check_in_state?: "missing" | "pending" | "confirmed" | "not_required";
  user_id?: number | string;
  username?: string;
  user?: {
    email?: string;
    role?: string;
    auth_provider?: string;
    profile?: {
      display_name?: string;
    };
  };
  account_role?: string;
  auth_provider?: string;
  connection_status?: "offline" | "online" | "live";
  last_checkpoint_at?: string | null;
  live_monitoring_online?: boolean;
  live_monitoring_sources?: Array<"screen_share" | "webcam">;
  live_monitoring_status?: "available" | "unavailable" | "unknown";
  total_score?: number;
  joined_at?: string;
  exam_status?: ExamStatusType;
  lock_reason?: string;
  violation_count?: number;
  submit_reason?: string;
  display_name?: string;
  started_at?: string;
  left_at?: string;
  locked_at?: string;
}

export interface ParticipantDashboardStatusDto {
  code?: string;
  label?: string;
  color?: string;
}

export interface ParticipantTimelineItemDto {
  id?: number | string;
  source?: "exam_event" | "activity";
  event_type?: string;
  timestamp?: string;
  message?: string;
  metadata?: Record<string, unknown>;
}

export interface ParticipantPaperReportRowDto {
  question_label?: string;
  question_id?: number | string;
  index?: number;
  question_type?: string;
  status?: ParticipantDashboardStatusDto;
  score?: number | null;
  max_score?: number;
  score_policy?: string;
}

export interface ParticipantPaperQuestionDetailDto extends ParticipantPaperReportRowDto {
  prompt?: string;
  options?: unknown[];
  correct_answer?: unknown;
  explanation?: string;
  answer?: Record<string, unknown>;
  feedback?: string;
  graded_by_username?: string | null;
  graded_at?: string | null;
  is_correct?: boolean | null;
}

export interface ParticipantCodingProblemRowDto {
  problem_id?: number | string;
  label?: string;
  title?: string;
  difficulty?: string | null;
  status?: string | null;
  score?: number;
  max_score?: number;
  tries?: number;
  time?: number | null;
}

export interface ParticipantCodingProblemDetailDto extends ParticipantCodingProblemRowDto {
  best_submission?: {
    id: number | string;
    status: SubmissionStatus;
    score: number;
    language: string;
    created_at: string;
  } | null;
}

export interface EventFeedItemDto {
  incident_key?: string;
  event_id?: string | number;
  event_type?: string;
  priority?: number;
  category?: string;
  penalized?: boolean;
  first_at?: string;
  last_at?: string;
  count?: number;
  has_evidence?: boolean;
  summary?: string;
  source?: string;
  user_name?: string;
  user_id?: number | string;
  metadata?: Record<string, unknown>;
}

export interface ParticipantDashboardDto {
  contest_type?: string;
  participant?: ContestParticipantDto;
  overview?: {
    total_score?: number;
    max_score?: number;
    solved?: number;
    total_problems?: number;
    rank?: number | null;
    total_participants?: number;
    effective_submissions?: number;
    accepted_submissions?: number;
    accepted_rate?: number;
    correct_rate?: number;
    graded_count?: number;
    total_questions?: number;
  };
  report?: {
    overview_rows?: ParticipantPaperReportRowDto[];
    question_details?: ParticipantPaperQuestionDetailDto[];
    problem_grid?: ParticipantCodingProblemRowDto[];
    problem_details?: ParticipantCodingProblemDetailDto[];
    trend?: {
      submission_timeline?: {
        submission_id: number | string;
        problem_id: number | string;
        problem_label: string | number;
        problem_title: string;
        status: SubmissionStatus;
        score: number;
        language: string;
        created_at: string;
        minutes_from_start: number;
      }[];
      cumulative_progress?: {
        created_at: string;
        minutes_from_start: number;
        score: number;
        solved: number;
      }[];
      status_counts?: Record<string, number>;
    };
  };
  timeline?: ParticipantTimelineItemDto[];
  event_feed?: EventFeedItemDto[];
  actions?: {
    can_download_report?: boolean;
    can_edit_status?: boolean;
    can_unlock?: boolean;
    can_reopen_exam?: boolean;
    retake_attempt_id?: string | null;
    can_view_evidence?: boolean;
    can_open_grading?: boolean;
  };
}

export interface ScoreboardRowDto {
  anonymous_name?: string;
  avatar_seed?: number;
  rank?: number;
  user?: { id?: number | string; username?: string };
  user_id?: number | string;
  display_name?: string;
  solved?: number;
  solved_count?: number;
  total_score?: number;
  total_score_val?: number;
  time?: number;
  penalty?: number;
  problems?: Record<string, ScoreboardProblemCell>;
}

export interface ScoreboardDto {
  contest?: { id?: number | string; name?: string };
  problems?: {
    id?: number | string;
    problem_id?: number | string;
    label: string;
    title?: string | null;
    order: number;
    score: number;
  }[];
  standings?: ScoreboardRowDto[];
  rows?: ScoreboardRowDto[];
}
