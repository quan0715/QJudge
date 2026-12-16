import { render, screen, fireEvent, within } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { ExamRailTarget } from "./examRailTarget";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import { ExamCardHeader, PaperCardHeader } from "./ExamCardHeader";
it("only shows the question title without extra metadata", () => {
  render(<ExamCardHeader title="Lab" />);
  expect(screen.getByRole("heading", { name:"Lab" })).toBeVisible();
  expect(screen.queryByText("預覽")).toBeNull();
});

it("moves paper controls into the rail and falls back to the header on phones", () => {
  const rail = document.createElement("div");
  const select = vi.fn();
  const toggle = vi.fn();
  const question = { questionType: "single_choice", score: 5 } as ExamQuestion;
  const header = (target: HTMLDivElement | null) => (
    <ExamRailTarget.Provider value={target}>
      <PaperCardHeader question={question} label="1" index={0} total={2}
        select={select} marked={false} toggle={toggle} />
    </ExamRailTarget.Provider>
  );
  const view = render(header(rail));
  const [flag, prev, next] = within(rail).getAllByRole("button");
  expect(prev).toBeDisabled();
  fireEvent.click(flag);
  fireEvent.click(next);
  expect(toggle).toHaveBeenCalledOnce();
  expect(select).toHaveBeenCalledWith(1);
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(header(null));
  expect(rail).toBeEmptyDOMElement();
  expect(screen.getAllByRole("button")).toHaveLength(3);
});
