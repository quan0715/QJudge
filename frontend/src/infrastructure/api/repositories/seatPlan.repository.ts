import type { SeatPlan } from "@/core/entities/seatPlan.entity";
import { httpClient, requestJson } from "../http.client";

const path = (contestId: string) => `/api/v1/contests/${contestId}/seat-plan/`;

export function getSeatPlan(contestId: string) {
  return requestJson<SeatPlan>(httpClient.get(path(contestId)));
}

export function saveSeatPlan(contestId: string, plan: SeatPlan) {
  return requestJson<SeatPlan>(httpClient.put(path(contestId), plan));
}
