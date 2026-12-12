import { useEffect } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import ContestWorkbenchScreen from "./ContestWorkbenchScreen";
const mocks = vi.hoisted(() => ({ leave: vi.fn() }));
beforeEach(() => { mocks.leave.mockReset().mockResolvedValue(undefined); });
const slots = vi.hoisted(() => ({ beforeLeave: vi.fn() }));
vi.mock("../exam/ExamWorkspaceSlots", () => ({ useExamBeforeLeave: slots.beforeLeave }));
vi.mock("./ContestGradingWorkbenchScreen", () => ({ default: () => <p>Grading</p> }));
vi.mock("./workbench/edit/WorkbenchEditScreen", () => ({
  default: function Editor({ registerBeforeLeave }: { registerBeforeLeave: (flush: (() => Promise<void>) | null) => void }) {
    useEffect(() => {
      registerBeforeLeave(mocks.leave);
      return () => registerBeforeLeave(null);
    }, [registerBeforeLeave]);
    return <p>Editing</p>;
  },
}));
vi.mock("@/features/contest/components/admin/examEditor/CodingTestEditorLayout", () => ({
  default: () => <p>Coding</p>,
}));

function Location() {
  const location = useLocation();
  return <output data-testid="query">{location.search}{location.hash}</output>;
}

function setup(mode: "edit" | "grade", contestType = "paper_exam") {
  render(
    <MemoryRouter initialEntries={["/?mode=work&grading_question=q&grading_student=s&workbench_mode=grade#answer"]}>
      <ContestWorkbenchScreen
        contestId="c"
        contest={{ id: "c", status: "published", contestType } as ContestDetail}
        workspaceMode={mode}
      />
      <Location />
    </MemoryRouter>,
  );
}

describe("workbench shell", () => {
  it("takes the workspace mode from the step and preserves other query keys and the hash", async () => {
    setup("edit");
    await screen.findByText("Editing");
    expect(screen.getByTestId("query")).toHaveTextContent(
      "?mode=work&grading_question=q&grading_student=s&workbench_mode=edit#answer",
    );
    expect(screen.queryByText("Beta")).toBeNull();
  });

  it("keeps grading deep links", async () => {
    setup("grade");
    await screen.findByText("Grading");
    expect(screen.getByTestId("query")).toHaveTextContent("grading_question=q&grading_student=s");
  });

  it("propagates a rejected save to the workspace before leaving", async () => {
    setup("edit");
    await screen.findByText("Editing");
    await waitFor(() => expect(slots.beforeLeave).toHaveBeenCalled());
    mocks.leave.mockRejectedValueOnce(new Error("save failed"));
    await expect(slots.beforeLeave.mock.lastCall![0]()).rejects.toThrow("save failed");
    expect(screen.getByText("Editing")).toBeVisible();
  });

  it("keeps the coding editor for a stale grading query", async () => {
    setup("edit", "coding");
    expect(await screen.findByText("Coding")).toBeVisible();
    expect(screen.getByTestId("query")).toHaveTextContent("workbench_mode=edit");
  });
});
