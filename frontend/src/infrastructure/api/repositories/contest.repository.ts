/**
 * Contest Repository Implementation
 *
 * Main contest operations including CRUD, registration, and scoreboard.
 */

import { httpClient, requestJson, ensureOk } from "@/infrastructure/api/http.client";
import type {
  Contest,
  ContestAnticheatConfig,
  ContestDetail,
  ScoreboardData,
} from "@/core/entities/contest.entity";
import type { ContestUpdatePayload } from "@/core/ports/contest.repository";
import {
  mapContestDto,
  mapContestDetailDto,
  mapScoreboardDto,
  mapContestUpdateRequestToDto,
  mapContestAnticheatConfigDto,
} from "@/infrastructure/mappers/contest.mapper";
import type {
  ContestDto,
  ContestDetailDto,
  ScoreboardDto,
} from "@/infrastructure/api/dto/contest.dto";

// ============================================================================
// Contest Repository Implementation
// ============================================================================

export const getContests = async (scope?: string): Promise<Contest[]> => {
  const query = scope ? `?scope=${scope}` : "";
  const data = await requestJson<{ results?: ContestDto[] } | ContestDto[]>(
    httpClient.get(`/api/v1/contests/${query}`),
    "Failed to fetch contests"
  );
  const results = Array.isArray(data) ? data : data.results || [];
  return results.map(mapContestDto);
};

export const getContest = async (
  id: string, rehearsal = false
): Promise<ContestDetail | undefined> => {
  const path = "/api/v1/contests/" + id + "/" + (rehearsal ? "?rehearsal=1" : "");
  const res = await httpClient.get(path, { suppressGlobalError: true });
  if (res.status === 404) return undefined;
  await ensureOk(Promise.resolve(res), "Failed to fetch contest");
  const data = await res.json() as ContestDetailDto;
  return mapContestDetailDto(data);
};

export const getAudienceOptions = (id: string) =>
  requestJson<{ id: number; username: string; name: string }[]>(
    httpClient.get("/api/v1/contests/" + id + "/audience-options/"),
  );

export const updateContest = async (
  id: string,
  data: ContestUpdatePayload
): Promise<Contest> => {
  const payload = mapContestUpdateRequestToDto(data);
  const responseData = await requestJson<ContestDto>(
    httpClient.patch(`/api/v1/contests/${id}/`, payload),
    "Failed to update contest"
  );
  return mapContestDto(responseData);
};

export const deleteContest = async (id: string): Promise<void> => {
  await ensureOk(
    httpClient.delete(`/api/v1/contests/${id}/`),
    "Failed to delete contest"
  );
};

export const getContestStandings = async (
  id: string,
  view?: "student" | "projection",
): Promise<ScoreboardData> => {
  const res = await httpClient.get(`/api/v1/contests/${id}/standings/` + (view ? "?view=" + view : ""));
  if (!res.ok) {
    if (res.status === 403) {
      throw new Error("Scoreboard not available yet");
    }
    const errorData = await res.json().catch(() => null);
    throw new Error(errorData?.detail || "Failed to fetch standings");
  }
  return mapScoreboardDto(await res.json() as ScoreboardDto);
};

export const getContestAnticheatConfig = async (
  id: string
): Promise<ContestAnticheatConfig> => {
  const data = await requestJson<any>( // Config DTO is complex, keeping any for internal parse
    httpClient.get(`/api/v1/contests/${id}/anticheat-config/`),
    "Failed to fetch anti-cheat config"
  );
  return mapContestAnticheatConfigDto(data);
};
