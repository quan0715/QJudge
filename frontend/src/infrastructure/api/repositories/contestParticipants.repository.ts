import type { ContestParticipantDto, ParticipantDashboardDto } from "../dto/contest.dto";
import { saveReport } from "../utils/download.client";
import { httpClient, requestJson, ensureOk } from "@/infrastructure/api/http.client";
import type { ContestParticipant, ExamStatusType, ParticipantDashboard } from "@/core/entities/contest.entity";
import { mapContestParticipantDto, mapParticipantDashboardDto } from "@/infrastructure/mappers";

export const getContestParticipants = async (
  contestId: string,
  signal?: AbortSignal,
): Promise<ContestParticipant[]> => {
  const data = await requestJson<ContestParticipantDto[]>(
    httpClient.get(`/api/v1/contests/${contestId}/participants/`, { signal }),
    "Failed to fetch participants"
  );
  return Array.isArray(data) ? data.map(mapContestParticipantDto) : [];
};

export const getParticipantDashboard = async (
  contestId: string,
  userId: string | number,
  signal?: AbortSignal,
): Promise<ParticipantDashboard> => {
  const data = await requestJson<ParticipantDashboardDto>(
    httpClient.get(`/api/v1/contests/${contestId}/participants/${userId}/dashboard/`, { signal }),
    "Failed to fetch participant dashboard",
  );
  return mapParticipantDashboardDto(data);
};

export const unlockParticipant = async (
  contestId: string,
  userId: number
): Promise<void> => {
  await ensureOk(
    httpClient.post(`/api/v1/contests/${contestId}/unlock_participant/`, {
      user_id: userId,
    }),
    "Failed to unlock participant"
  );
};

export const updateParticipant = async (
  contestId: string,
  userId: number,
  data: { exam_status: ExamStatusType; lock_reason?: string }
): Promise<void> => {
  await ensureOk(
    httpClient.patch(`/api/v1/contests/${contestId}/update_participant/`, {
      user_id: userId,
      ...data,
    }),
    "Failed to update participant"
  );
};

export const requestPracticeRetake = async (contestId: string, attemptId: string): Promise<void> => {
  await ensureOk(
    httpClient.post(`/api/v1/contests/${contestId}/practice_retake/`, { attempt_id: attemptId }),
    "Failed to request a practice retake"
  );
};

export const grantRetake = async (contestId: string, userId: number, attemptId: string): Promise<void> => {
  await ensureOk(
    httpClient.post(`/api/v1/contests/${contestId}/grant_retake/`, {
      user_id: userId,
      attempt_id: attemptId,
    }),
    "Failed to grant a retake"
  );
};

export const reopenExam = async (
  contestId: string,
  userId: number
): Promise<void> => {
  await ensureOk(
    httpClient.post(`/api/v1/contests/${contestId}/reopen_exam/`, {
      user_id: userId,
    }),
    "Failed to reopen exam"
  );
};

/**
 * Download individual participant's exam report as PDF (Admin only)
 * @param contestId - Contest ID
 * @param userId - Target user ID
 * @param language - Report language (default: zh-TW)
 * @param scale - PDF scale factor (0.5 to 2.0, default 1.0)
 */
export const downloadParticipantReport = async (
  contestId: string,
  userId: string | number,
  language: string = "zh-TW",
  scale: number = 1.0
): Promise<void> => {
  await saveReport(
    `/api/v1/contests/${contestId}/participants/${userId}/report/`,
    new URLSearchParams({ language }),
    scale,
    `report_${contestId}_${userId}.pdf`,
    "participant",
  );
};
