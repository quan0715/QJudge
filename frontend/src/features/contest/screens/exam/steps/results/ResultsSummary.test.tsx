import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ResultsQuestion } from "./resultsModel";
import { ResultsSummary } from "./ResultsSummary";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const question = (id: string, label: string, rate: number | null): ResultsQuestion => ({
  id, label, rate, kind: "essay", prompt: "", maxScore: 4, counted: true, answered: 1, average: null, distribution: [],
});
const bands = ["0-9%", "10-19%", "20-29%", "30-39%", "40-49%", "50-59%", "60-69%", "70-79%", "80-89%", "90-100%"]
  .map((rangeLabel, index) => ({ rangeLabel, count: index }));

function renderSummary(overrides: Partial<ComponentProps<typeof ResultsSummary>> = {}) {
  const props: ComponentProps<typeof ResultsSummary> = {
    kindLabel: "紙本考試", name: "期中考", schedule: "2026/10/27 13:20 – 16:20", published: false,
    average: 62.06, median: 64, maxTotal: 100, totals: [30, 60, 87], participantCount: 62, bands,
    questions: [question("q1", "01", 0.9), question("q3", "03", 0.2)],
    busy: false, onTogglePublish: vi.fn(), onExport: vi.fn(), onJump: vi.fn(),
    ...overrides,
  };
  render(<MemoryRouter><ResultsSummary {...props} /></MemoryRouter>);
  return props;
}

it("shows the dashboard average and the derived numbers", () => {
  renderSummary();
  expect(screen.getByText("62.06")).toBeVisible();
  expect(screen.getByText("64.00")).toBeVisible();
  expect(screen.getByText("87")).toBeVisible();
  expect(screen.getByText("3/62")).toBeVisible();
  expect(screen.getByText("67%")).toBeVisible();
});

it("shows dashes when nobody has submitted", () => {
  renderSummary({ average: null, median: null, totals: [] });
  expect(screen.getAllByText("—")).toHaveLength(4);
});

it("lists bands from the lowest at the top", () => {
  renderSummary();
  const rows = screen.getAllByTestId("results-band");
  expect(rows).toHaveLength(10);
  expect(rows[0]).toHaveTextContent("0–9");
  expect(rows[9]).toHaveTextContent("90–100");
});

it("jumps to a question from the grid", () => {
  const { onJump } = renderSummary();
  fireEvent.click(screen.getByRole("button", { name: "03" }));
  expect(onJump).toHaveBeenCalledWith("q3");
});

it("offers retract when the results are published", () => {
  const { onTogglePublish } = renderSummary({ published: true });
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.retract" }));
  expect(onTogglePublish).toHaveBeenCalled();
});

it("exports results", () => {
  const { onExport } = renderSummary();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.export" }));
  expect(onExport).toHaveBeenCalled();
});

it("links pending appeals to grading when given", () => {
  renderSummary({ appeals: { pending: 0, href: "/grade" } });
  expect(screen.getByRole("link", { name: "examWorkspace.results.toGrading" })).toHaveAttribute("href", "/grade");
});
