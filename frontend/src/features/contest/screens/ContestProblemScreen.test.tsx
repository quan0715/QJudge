import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { it, expect, vi } from "vitest";
import ContestProblemScreen from "./ContestProblemScreen";
vi.mock("@/features/auth/contexts/AuthContext", () => ({useAuth:() => ({user:null})}));
vi.mock("@/features/contest/contexts/ContestContext", () => ({useContest:() => ({contest:{contestType:"coding",status:"published",hasStarted:true,problems:[{id:"p",maxScore:30}]}})}));
vi.mock("@/features/contest/hooks/useContestNavigationGuard", () => ({useContestNavigationGuard:vi.fn()}));
vi.mock("@/features/contest/hooks/useContestProblemSelection", () => ({useContestProblemSelection:() => ({
  problems:[],selectedProblem:{title:"Lab"},selectedProblemId:"p",selectedProblemLabel:"A",
})}));
vi.mock("@/features/contest/hooks/useCodingRuntimeNavigator", () => ({useCodingRuntimeNavigator:vi.fn()}));
vi.mock("@/features/problems/contexts/useJudgeQueue", () => ({useJudgeProblemStatuses:() => ({}),useLatestSubmissionVerdicts:() => ({})}));
vi.mock("../components/coding/CodingAnswerCard", () => ({CodingAnswerCard:({points}:{points:number}) => <output>{points}</output>}));
it("opens the coding answer card with the binding's points", () => {
  render(<MemoryRouter initialEntries={["/classrooms/r/contest/c/solve/p"]}><Routes>
    <Route path="/classrooms/:classroomId/contest/:contestId/solve/:problemId" element={<ContestProblemScreen />} /></Routes></MemoryRouter>);
  expect(screen.getByRole("status")).toHaveTextContent("30");
});
