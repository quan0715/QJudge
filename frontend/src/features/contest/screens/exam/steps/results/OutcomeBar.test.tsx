import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AnswerStrip, CompositionBar, OutcomeLegend } from "./OutcomeBar";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it("sizes the composition segments by count and skips empty outcomes", () => {
  const { container } = render(<CompositionBar counts={{ full: 3, partial: 0, zero: 1, blank: 2, pending: 0 }} />);
  const segments = [...container.querySelectorAll("i[data-outcome]")];
  expect(segments.map((segment) => segment.getAttribute("data-outcome"))).toEqual(["full", "zero", "blank"]);
  expect(segments.map((segment) => (segment as HTMLElement).style.flexGrow)).toEqual(["3", "1", "2"]);
});

it("draws nothing inside the bar when there are no students", () => {
  const { container } = render(<CompositionBar counts={{ full: 0, partial: 0, zero: 0, blank: 0, pending: 0 }} />);
  expect(container.querySelectorAll("i[data-outcome]")).toHaveLength(0);
});

it("makes answer strip cells buttons only when they open something", () => {
  const onCell = vi.fn();
  const { rerender } = render(<AnswerStrip outcomes={["full", "blank"]} labels={["01 4/4", "02 —"]} onCell={onCell} />);
  fireEvent.click(screen.getByRole("button", { name: "02 —" }));
  expect(onCell).toHaveBeenCalledWith(1);
  rerender(<AnswerStrip outcomes={["full", "blank"]} labels={["01 4/4", "02 —"]} />);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByTitle("01 4/4")).toHaveAttribute("data-outcome", "full");
});

it("names every outcome in the legend", () => {
  render(<OutcomeLegend />);
  for (const key of ["full", "partial", "zero", "blank", "pending"]) {
    expect(screen.getByText("examWorkspace.results.outcome." + key)).toBeInTheDocument();
  }
});
