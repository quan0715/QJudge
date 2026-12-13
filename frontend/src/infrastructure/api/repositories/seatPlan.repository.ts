import type { MySeat, SeatPlan } from "@/core/entities/seatPlan.entity";
import { httpClient, requestJson } from "../http.client";

const path = (contestId: string) => `/api/v1/contests/${contestId}/seat-plan/`;

export function getSeatPlan(contestId: string) {
  return requestJson<SeatPlan>(httpClient.get(path(contestId)));
}

export function saveSeatPlan(contestId: string, plan: SeatPlan) {
  return requestJson<SeatPlan>(httpClient.put(path(contestId), plan));
}

/** Presentation-only labels: projected names, blank desks and null aisles. */
export function getSeatProjection(contestId: string) {
  return requestJson<SeatPlan>(httpClient.get(`/api/v1/contests/${contestId}/seat-projection/`, { suppressGlobalError: true }));
}

export function getMySeat(contestId: string) {
  return requestJson<{ seat: MySeat | null }>(httpClient.get(
    `/api/v1/contests/${contestId}/my-seat/`, { suppressGlobalError: true },
  ));
}
