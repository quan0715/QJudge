import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { UnitStack, type StackItem } from "./UnitStack";

const items: StackItem[] = [
  { id: "a", rate: 0.5, title: "學生 a · 125" },
  { id: "b", rate: 0.9, title: "學生 b · 225" },
  { id: "c", rate: 0.92, title: "學生 c · 230", label: "07" },
];
const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((rate) => ({ rate, label: String(rate * 250) }));

function renderStack(overrides: Partial<Parameters<typeof UnitStack>[0]> = {}) {
  const props = {
    items, step: 0.05, ticks, label: "總分分布",
    average: { rate: 0.645, label: "平均 161.2" },
    highlight: null, selectedColumn: null, onHover: vi.fn(), onSelectColumn: vi.fn(),
    ...overrides,
  };
  const view = render(<UnitStack {...props} />);
  return { ...view, props };
}

it("renders one block per item named by its title", () => {
  renderStack();
  expect(screen.getAllByRole("button").map((block) => block.getAttribute("aria-label"))).toEqual(
    expect.arrayContaining(["學生 a · 125", "學生 b · 225", "學生 c · 230"]),
  );
  expect(screen.getAllByRole("button")).toHaveLength(3);
  expect(screen.getByText("07")).toBeInTheDocument();
});

it("colours each block by its grade band", () => {
  renderStack();
  expect(screen.getByRole("button", { name: "學生 a · 125" })).toHaveAttribute("data-grade", "mid");
  expect(screen.getByRole("button", { name: "學生 b · 225" })).toHaveAttribute("data-grade", "high");
});

it("picks a block's column on click and Enter and reports hover", () => {
  const { props } = renderStack();
  fireEvent.click(screen.getByRole("button", { name: "學生 b · 225" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "學生 a · 125" }), { key: "Enter" });
  expect(props.onSelectColumn).toHaveBeenNthCalledWith(1, 18);
  expect(props.onSelectColumn).toHaveBeenNthCalledWith(2, 10);
  const block = screen.getByRole("button", { name: "學生 a · 125" });
  fireEvent.mouseEnter(block);
  fireEvent.mouseLeave(block);
  expect(props.onHover).toHaveBeenNthCalledWith(1, "a");
  expect(props.onHover).toHaveBeenNthCalledWith(2, null);
});

it("lets go of the column when one of its blocks is picked again", () => {
  const { props } = renderStack({ selectedColumn: 18 });
  fireEvent.click(screen.getByRole("button", { name: "學生 c · 230" }));
  expect(props.onSelectColumn).toHaveBeenCalledWith(null);
});

it("lets go of the column when the blank plot is clicked", () => {
  const { container, props } = renderStack({ selectedColumn: 18 });
  fireEvent.click(container.querySelector("svg") as SVGElement);
  expect(props.onSelectColumn).toHaveBeenCalledWith(null);
});

it("marks the picked column and fades the blocks outside it", () => {
  renderStack({ selectedColumn: 18 });
  expect(screen.getByRole("button", { name: "學生 a · 125" })).toHaveAttribute("data-out", "true");
  expect(screen.getByRole("button", { name: "學生 b · 225" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "學生 b · 225" })).not.toHaveAttribute("data-out");
});

it("dims the other blocks while one is highlighted", () => {
  const { container } = renderStack({ highlight: "b" });
  expect(container.querySelector("svg")).toHaveAttribute("data-dim", "true");
  expect(screen.getByRole("button", { name: "學生 b · 225" })).toHaveAttribute("data-hl", "true");
  expect(screen.getByRole("button", { name: "學生 a · 125" })).not.toHaveAttribute("data-hl");
});

it("marks the average with a quiet line named only for assistive tech, and draws no pass line", () => {
  renderStack();
  expect(screen.getByRole("img", { name: "平均 161.2" })).toBeInTheDocument();
  expect(screen.queryByText("平均 161.2")).toBeNull();
  expect(screen.queryByText(/及格/)).toBeNull();
  expect(screen.getByText("250")).toBeInTheDocument();
  expect(screen.getByRole("figure", { name: "總分分布" })).toBeInTheDocument();
});

it("draws an empty plot without blocks or an average", () => {
  renderStack({ items: [], average: null });
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.queryByRole("img", { name: "平均 161.2" })).toBeNull();
});

it("names the highlighted block and how many share its column", () => {
  renderStack({ highlight: "b", columnNote: (column: number, count: number) => "第 " + column + " 欄 " + count + " 人" });
  const tip = screen.getByRole("tooltip");
  expect(tip).toHaveTextContent("學生 b · 225");
  expect(tip).toHaveTextContent("第 18 欄 2 人");
});

it("shows no count card without a highlight", () => {
  renderStack({ columnNote: () => "x" });
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("keeps a tall column inside the plot", () => {
  const tall = Array.from({ length: 40 }, (_, index) => ({ id: "t" + index, rate: 0.82, title: "t" + index }));
  const { container } = renderStack({ items: tall, average: null });
  const top = Math.min(...[...container.querySelectorAll("[role=button]")].map((block) =>
    Number(/translate\([^,]+,\s*(-?[\d.]+)px\)/.exec(block.getAttribute("style") ?? "")![1])));
  const gridTop = Math.min(...[...container.querySelectorAll("line")].map((line) => Number(line.getAttribute("y1"))));
  expect(top).toBeGreaterThanOrEqual(gridTop);
});

it("lays the average's hover strip under the blocks, so a block on the average still picks its column", () => {
  const { container, props } = renderStack({ average: { rate: 0.645, label: "平均 161.2", note: "" } });
  const strip = container.querySelector("[data-average-hit]") as SVGElement;
  for (const block of screen.getAllByRole("button")) {
    expect(strip.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  fireEvent.mouseEnter(strip);
  expect(screen.getByRole("tooltip")).toHaveTextContent("平均 161.2");
  fireEvent.click(screen.getByRole("button", { name: "學生 b · 225" }));
  expect(props.onSelectColumn).toHaveBeenCalledTimes(1);
});

it("names the average and splits the class around it on hover or focus", () => {
  const { container } = renderStack({ average: { rate: 0.645, label: "平均 161.2", note: "高於平均 2 人 · 低於 1 人" } });
  const line = screen.getByRole("img", { name: "平均 161.2" });
  expect(line).toHaveAttribute("tabindex", "0");
  fireEvent.mouseEnter(line);
  const tip = screen.getByRole("tooltip");
  expect(tip).toHaveTextContent("平均 161.2");
  expect(tip).toHaveTextContent("高於平均 2 人 · 低於 1 人");
  expect(container.querySelector("svg")).toHaveAttribute("data-split", "true");
  expect(screen.getByRole("button", { name: "學生 a · 125" })).toHaveAttribute("data-below", "true");
  expect(screen.getByRole("button", { name: "學生 b · 225" })).not.toHaveAttribute("data-below");
  fireEvent.mouseLeave(line);
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  fireEvent.focus(line);
  expect(screen.getByRole("tooltip")).toHaveTextContent("平均 161.2");
});

it("lights a whole score column under the pointer, names it, and picks it on click", () => {
  const columnNote = (column: number, count: number) => `欄 ${column} · ${count} 人`;
  const { container, props } = renderStack({ columnNote });
  expect(container.querySelector("[data-column-hit='0']")).toBeNull();
  const column = container.querySelector("[data-column-hit='18']") as SVGElement;
  fireEvent.mouseEnter(column);
  expect(container.querySelector("[data-column-hover]")).not.toBeNull();
  expect(screen.getByRole("tooltip")).toHaveTextContent("欄 18 · 2 人");
  fireEvent.click(column);
  expect(props.onSelectColumn).toHaveBeenCalledWith(18);
  fireEvent.mouseLeave(column);
  expect(container.querySelector("[data-column-hover]")).toBeNull();
});
