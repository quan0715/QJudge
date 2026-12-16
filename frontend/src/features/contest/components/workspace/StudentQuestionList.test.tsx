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
it.each([false, true])("keeps the list accessible without a visible heading or progress total (coding: %s)", coding => {
  setup(coding);
  expect(screen.getByRole("region", { name: "studentWorkspace.questions" })).toBeVisible();
  expect(screen.queryByText("studentWorkspace.questions")).toBeNull();
  expect(screen.queryByText(/1 \/ 3/)).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(3);
});
it("marks the current question", () => { setup(); expect(screen.getAllByRole("button")[1]).toHaveAttribute("aria-current", "true"); });
it("selects a question on click", () => {
  const nav = setup();
  fireEvent.click(screen.getAllByRole("button")[2]);
  expect(nav.onSelect).toHaveBeenCalledWith(2);
});
it("keeps verdicts in icon labels and tooltips without printing them beside the title", () => {
  setup(true);
  const buttons = screen.getAllByRole("button");
  ["AC", "WA", "評測中"].forEach((status, index) => {
    const icon = screen.getByRole("img", { name: new RegExp(status) });
    expect(icon).toHaveAttribute("title", icon.getAttribute("aria-label"));
    expect(buttons[index]).toHaveAccessibleName(new RegExp(status));
    expect(buttons[index]).not.toHaveTextContent(status);
  });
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
  expect(screen.getByRole("button")).toHaveAccessibleName(/TLE/);
  expect(screen.getByRole("button")).not.toHaveAccessibleName(/WA/);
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

it("replaces only accepted coding labels with a check and keeps the problem name accessible", () => {
  const nav = setup(true, true);
  const [ac, wrong, judging] = screen.getAllByRole("button");
  expect(ac).toHaveAccessibleName(/1 Lab 1.*AC/);
  expect(ac.textContent).toBe("");
  expect(ac.querySelector("svg")).toBeVisible();
  expect(wrong).toHaveTextContent("2");
  expect(judging).toHaveTextContent("3");
  expect(judging).toHaveAttribute("aria-busy", "true");
  fireEvent.click(ac);
  expect(nav.onSelect).toHaveBeenCalledWith(0);
});
