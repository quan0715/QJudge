import { httpClient, requestJson } from "@/infrastructure/api/http.client";
import { mapResourceList, type ResourceList } from "@/infrastructure/api/utils/resource.client";
import type { ContestDto } from "@/infrastructure/api/dto/contest.dto";
import { mapContestDto } from "@/infrastructure/mappers/contest.mapper";

export async function getContests() {
  const data = await requestJson<ResourceList<ContestDto>>(httpClient.get("/api/v1/contests/"));
  return mapResourceList(data, mapContestDto).results;
}
