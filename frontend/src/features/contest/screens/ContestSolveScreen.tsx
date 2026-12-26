import type { ComponentType } from "react";
import { useParams } from "react-router-dom";
import type { ContestType } from "@/core/entities/contest.entity";
import { useContest } from "@/features/contest/contexts/ContestContext";
import ContestProblemScreen from "./ContestProblemScreen";
import PaperExamAnsweringScreen from "./paperExam/PaperExamAnsweringScreen";

// This route is already lazy. Keep both screens out of the entry-path and export helpers.
const screens: Record<ContestType, ComponentType> = {
  coding: ContestProblemScreen,
  paper_exam: PaperExamAnsweringScreen,
};

export default function ContestSolveScreen() {
  const { contestId } = useParams();
  const { contest } = useContest();
  const SolveScreen = screens[contest?.contestType ?? "coding"] ?? ContestProblemScreen;
  return contestId ? <SolveScreen /> : null;
}
