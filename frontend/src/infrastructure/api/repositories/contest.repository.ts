import { mapResourceList, readResource, type ResourceList } from "../utils/resource.client";
/**
 * Contest Repository Implementation
 *
 * Main contest operations including CRUD, registration, and scoreboard.
 */

import { httpClient, requestJson, ensureOk } from "@/infrastructure/api/http.client";
import type {
  Contest,
  ContestAnticheatConfig,
  ContestUpdateRequest,
  ContestDetail,
  ScoreboardData,
} from "@/core/entities/contest.entity";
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
  const data = await requestJson<ResourceList<ContestDto>>(
    httpClient.get(`/api/v1/contests/${query}`),
    "Failed to fetch contests"
  );
  return mapResourceList(data, mapContestDto).results;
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
  data: ContestUpdateRequest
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
  const data = await readResource<ScoreboardDto>(res, "Scoreboard not available yet", "Failed to fetch standings");
  return mapScoreboardDto(data);
};

export const getContestAnticheatConfig = async (
  id: string
): Promise<ContestAnticheatConfig> => {
  const data = await requestJson<unknown>(
    httpClient.get(`/api/v1/contests/${id}/anticheat-config/`),
    "Failed to fetch anti-cheat config"
  );
  return mapContestAnticheatConfigDto(data);
};
