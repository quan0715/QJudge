import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ContestRuntimeNavigatorState } from "../../contexts/contestRuntimeNavigatorStore";
import { StudentQuestionList } from "./StudentQuestionList";

function setup(coding = false, collapsed = false, markedIds = new Set<string>()) {
  const navigator = {
    coding, markedIds, activeIndex: 1, answeredIds: new Set(["1"]), onSelect: vi.fn(),
    judgeStatuses: { p1: "accepted", p3: "judging" },
    items: ["1", "2", "3"].map((id) => coding
      ? { kind: "coding", data: { id, problemId: "p" + id, title: "Lab " + id, label: id, userStatus: id === "2" ? "WA" : null } }
      : { kind: "question", data: { id, questionType: "single_choice", prompt: "**Prompt** " + id, order: Number(id) } }),
  } as ContestRuntimeNavigatorState;
  render(<StudentQuestionList navigator={navigator} collapsed={collapsed} />);
  return navigator;
}
it("shows answered count for paper", () => { setup(); expect(screen.getByText(/1 \/ 3/)).toBeVisible(); });
it("marks the current question", () => { setup(); expect(screen.getAllByRole("button")[1]).toHaveAttribute("aria-current", "true"); });
it("selects a question on click", () => {
  const nav = setup();
  fireEvent.click(screen.getAllByRole("button")[2]);
  expect(nav.onSelect).toHaveBeenCalledWith(2);
});
it("shows judge result codes for coding", () => {
  setup(true);
  expect(screen.getByText("AC")).toBeVisible();
  expect(screen.getByText("評測中")).toBeVisible();
  expect(screen.getByText("WA")).toBeVisible();
  expect(screen.getByText(/1 \/ 3/)).toBeVisible();
});
it("keeps collapsed labels short and announces their answer status", () => {
  setup(false, true, new Set(["1"]));
  expect(screen.getAllByRole("button")[0]).toHaveAccessibleName(/workspace.status.answered.*workspace.status.marked/);
  expect(screen.getAllByRole("button")[1]).toHaveAccessibleName(/workspace.status.unanswered/);
  expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["1", "2", "3"]);
});
it("shows the live verdict before the problem summary refreshes", () => {
  const navigator: ContestRuntimeNavigatorState = {coding:true, activeIndex:0, onSelect:vi.fn(), answeredIds:new Set(),
    judgeStatuses:{p:"rejected"}, judgeVerdicts:{p:"TLE"}, items:[{kind:"coding",data:{id:"binding",problemId:"p",label:"A",title:"Lab",userStatus:"WA"}}]};
  render(<StudentQuestionList navigator={navigator} collapsed={false} />);
  expect(screen.getByRole("button")).toHaveTextContent("TLE");
});

it("shows plain prompt previews and reveals the active row without changing answers", () => {
  const reveal = vi.fn();
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: reveal });
  try {
    const nav = setup();
    expect(screen.getByText("Prompt 2")).toBeVisible();
    expect(reveal.mock.contexts[0]).toBe(screen.getAllByRole("button")[1]);
    expect(nav.onSelect).not.toHaveBeenCalled();
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});

it("keeps coding verdicts available in the collapsed list", () => {
  setup(true, true);
  expect(screen.getAllByRole("button")[0]).toHaveAccessibleName(/AC/);
  expect(screen.getAllByRole("button")[1]).toHaveAccessibleName(/WA/);
  expect(screen.getAllByRole("button")[2]).toHaveAccessibleName(/評測中/);
});
