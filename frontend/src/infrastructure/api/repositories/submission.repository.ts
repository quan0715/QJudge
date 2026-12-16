import { httpClient, requestJson } from "@/infrastructure/api/http.client";
import { buildQuery } from "@/infrastructure/api/utils/buildQuery.client";
import type { SubmissionDetail } from "@/core/entities/submission.entity";
import type {
  GetSubmissionsParams,
  GetSubmissionsResult,
  SubmitSolutionPayload,
} from "@/core/ports/submission.repository";
import {
  mapSubmissionDto,
  mapSubmissionDetailDto,
} from "@/infrastructure/mappers/submission.mapper";
import type { SubmissionDto, SubmissionDetailDto } from "@/infrastructure/api/dto/submission.dto";

// ============================================================================
// Submission Repository Implementation
// ============================================================================

function submissionRepository(base: string) {
  const submitSolution = async (
    data: SubmitSolutionPayload
  ): Promise<SubmissionDetail> => {
    const responseData = await requestJson<SubmissionDetailDto>(
      httpClient.post(base, {
        problem: data.problem_id,
        language: data.language,
        code: data.code,
        contest: data.contest_id,
      }),
      "Submission failed"
    );
    return mapSubmissionDetailDto(responseData);
  };

  const getSubmissions = async (
    params?: GetSubmissionsParams
  ): Promise<GetSubmissionsResult> => {
    const query = buildQuery(params as Record<string, unknown>);

    const data = await requestJson<{ results?: SubmissionDto[]; count?: number } | SubmissionDto[]>(
      httpClient.get(`${base}${query}`),
      "Failed to fetch submissions"
    );

    const results = Array.isArray(data) ? data : data.results || [];
    const count = !Array.isArray(data) && data.count != null ? data.count : results.length;

    return {
      results: results.map(mapSubmissionDto),
      count,
    };
  };

  const getSubmission = async (id: string): Promise<SubmissionDetail> => {
    const res = await httpClient.get(`${base}${id}/`);

    if (!res.ok) {
      if (res.status === 403) {
        throw new Error("Permission denied");
      }
      const errorData = await res.json().catch(() => null);
      throw new Error(errorData?.detail || "Failed to fetch submission");
    }

    const data = await res.json() as SubmissionDetailDto;
    return mapSubmissionDetailDto(data);
  };

  return { submitSolution, getSubmissions, getSubmission };
}

export const { submitSolution, getSubmissions, getSubmission } = submissionRepository("/api/v1/submissions/");
export const rehearsalSubmissions = submissionRepository("/api/v1/submissions/rehearsal/");

export const handInRehearsal = (contestId: string, requestId: string, answers: Record<string, unknown> = {}) =>
  requestJson<{ id: number; submitted_at: string }>(
    httpClient.post("/api/v1/submissions/rehearsal/" + contestId + "/hand-in/", {
      request_id: requestId,
      answers: Object.entries(answers).map(([question_id, answer]) => ({ question_id, answer })),
    }),
    "Failed to save trial hand-in",
  );
