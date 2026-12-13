import type { MySeat, SeatPlan } from "@/core/entities/seatPlan.entity";
import { httpClient, requestJson } from "../http.client";

const path = (contestId: string) => `/api/v1/contests/${contestId}/seat-plan/`;

type PlanResponse = Omit<SeatPlan, "excludedUserIds"> & { excluded_user_ids?: string[] };

function readPlan({ excluded_user_ids, ...plan }: PlanResponse): SeatPlan {
  return { ...plan, excludedUserIds: excluded_user_ids ?? [] };
}

export function getSeatPlan(contestId: string) {
  return requestJson<PlanResponse>(httpClient.get(path(contestId))).then(readPlan);
}

export function saveSeatPlan(contestId: string, { excludedUserIds, ...plan }: SeatPlan) {
  return requestJson<PlanResponse>(httpClient.put(path(contestId), {
    ...plan, excluded_user_ids: excludedUserIds ?? [],
  })).then(readPlan);
}

/** Presentation-only labels: projected names, blank desks and null aisles. */
export function getSeatProjection(contestId: string) {
  return requestJson<SeatPlan>(httpClient.get(`/api/v1/contests/${contestId}/seat-projection/`, { suppressGlobalError: true }));
}

export function getMySeat(contestId: string) {
  return requestJson<{ seat: MySeat | null; excluded?: boolean }>(httpClient.get(
    `/api/v1/contests/${contestId}/my-seat/`, { suppressGlobalError: true },
  ));
}
