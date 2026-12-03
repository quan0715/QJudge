import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import GradeStep from "./GradeStep";

vi.mock("../../ContestSubmissionListScreen", () => ({ default: () => <p>submissions</p> }));
vi.mock("../../settings/ContestWorkbenchScreen", () => ({
  default: ({ workspaceMode, gradeAction }: { workspaceMode?: string; gradeAction?: ReactNode }) => <><p>workbench {workspaceMode}</p>{gradeAction}</>,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it.each([["coding", "submissions"], ["paper_exam", "workbench grade"]])(
  "routes %s grading to its corresponding surface", (contestType, expected) => {
    const requestStep = vi.fn();
    render(<MemoryRouter><ExamWorkspaceSlots.Provider value={{ actionHost: document.body, registerBeforeLeave: () => () => {}, requestStep }}>
      <GradeStep contestId="exam" contest={{ id: "exam", contestType } as ContestDetail} />
    </ExamWorkspaceSlots.Provider></MemoryRouter>);
    expect(screen.getByText(expected)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.grade.finish" }));
    expect(requestStep).toHaveBeenCalledWith("results");
  },
);
