import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AnswerStrip, OutcomeLegend } from "./OutcomeBar";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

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
