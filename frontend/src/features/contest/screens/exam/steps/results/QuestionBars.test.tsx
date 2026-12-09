import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuestionBars, type BarItem } from "./QuestionBars";

const counts = (full: number, partial: number, zero: number, blank: number) => ({ full, partial, zero, blank, pending: 0 });
const items: BarItem[] = [
  { id: "q1", label: "01", title: "第 01 題", counts: counts(6, 2, 0, 2) },
  { id: "q2", label: "02", title: "第 02 題", counts: counts(2, 0, 4, 4) },
];

function renderBars(overrides: Partial<Parameters<typeof QuestionBars>[0]> = {}) {
  const props = {
    items, label: "各題作答情形", highlight: null, onHover: vi.fn(), onSelect: vi.fn(),
    outcomeLabels: { full: "滿分", partial: "部分得分", zero: "0 分", blank: "空白", pending: "待批改" }, peopleUnit: "人",
    ...overrides,
  };
  return { ...render(<QuestionBars {...props} />), props };
}

const bar = (name: string) => screen.getByRole("button", { name });
const segments = (name: string) => [...bar(name).querySelectorAll("rect[data-outcome]")];
const heights = (name: string) => segments(name).map((segment) => Number(segment.getAttribute("height")));

it("draws one bar per question in the given order", () => {
  renderBars();
  expect(screen.getAllByRole("button").map((item) => item.getAttribute("aria-label"))).toEqual(["第 01 題", "第 02 題"]);
  expect(screen.getByText("02")).toBeInTheDocument();
});

it("stacks full, partial, zero and blank from the bottom and skips outcomes nobody had", () => {
  renderBars();
  expect(segments("第 01 題").map((segment) => segment.getAttribute("data-outcome"))).toEqual(["full", "partial", "blank"]);
  expect(segments("第 02 題").map((segment) => segment.getAttribute("data-outcome"))).toEqual(["full", "zero", "blank"]);
});

it("sizes each segment by its share of the students", () => {
  renderBars();
  const [full, partial, blank] = heights("第 01 題");
  expect(full / partial).toBeCloseTo(3, 1);
  expect(partial).toBeCloseTo(blank, 5);
  const total = (name: string) => heights(name).reduce((sum, height) => sum + height, 0);
  expect(total("第 01 題")).toBeCloseTo(total("第 02 題"), 5);
});

it("opens a question by click or keyboard and reports hover", () => {
  const { props } = renderBars();
  fireEvent.click(bar("第 01 題"));
  fireEvent.keyDown(bar("第 02 題"), { key: "Enter" });
  fireEvent.mouseEnter(bar("第 01 題"));
  expect(props.onSelect.mock.calls).toEqual([["q1"], ["q2"]]);
  expect(props.onHover).toHaveBeenCalledWith("q1");
});

it("dims the other bars while one is highlighted", () => {
  const { container } = renderBars({ highlight: "q2" });
  expect(container.querySelector("svg")).toHaveAttribute("data-dim", "true");
  expect(bar("第 02 題")).toHaveAttribute("data-hl", "true");
});

it("lists how many students reached each outcome for the highlighted question", () => {
  renderBars({ highlight: "q2" });
  const tip = screen.getByRole("tooltip");
  expect(tip.querySelector("strong")).toHaveTextContent("02");
  expect([...tip.querySelectorAll("li")].map((row) => row.textContent)).toEqual(["滿分2 人20%", "0 分4 人40%", "空白4 人40%"]);
});

it("shows no count card while nothing in the chart is highlighted", () => {
  renderBars();
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});
