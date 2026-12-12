import type { ContestDetail } from "@/core/entities/contest.entity";
import type { AdminPanelId } from "./types";

export function getAvailablePanels(contest?: ContestDetail | null): AdminPanelId[] {
  return contest?.status === "draft"
    ? ["overview", "grading-workbench"]
    : ["overview", "participants", "grading-workbench"];
}
