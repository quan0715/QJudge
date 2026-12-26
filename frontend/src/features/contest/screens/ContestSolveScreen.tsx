import { lazy, type ComponentType } from "react";
import { useParams } from "react-router-dom";
import type { ContestType } from "@/core/entities/contest.entity";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { RouteLoadingBoundary } from "@/shared/ui/RouteLoadingBoundary";

const screens: Record<ContestType, ComponentType> = {
  coding: lazy(() => import("./ContestProblemScreen")),
  paper_exam: lazy(() => import("./paperExam/PaperExamAnsweringScreen")),
};

export default function ContestSolveScreen() {
  const { contestId } = useParams();
  const { contest } = useContest();
  const SolveScreen = screens[contest?.contestType ?? "coding"];
  return contestId ? <RouteLoadingBoundary><SolveScreen /></RouteLoadingBoundary> : null;
}
