import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { DomainResults } from "./DomainResults";
import type { ResultsData } from "./resultsModel";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainResults: async () => [
    { name: "Pending", questions: [], rates: { a: null, b: null }, average: null, maximum: 0 },
    { name: "Boundary", questions: ["q"], rates: { a: 0.6, b: null }, average: 0.6, maximum: 3 },
    { name: "Loops", questions: ["q"], rates: { a: 2 / 3, b: 0 }, average: 1 / 3, maximum: 3 },
  ],
}));

it("keeps the graded question rate distinct from the domain average including a blank", async () => {
  const data: ResultsData = {
    questions: [{ id: "q", label: "F", kind: "coding", prompt: "Count", maxScore: 3, counted: true,
      answered: 1, average: 2, rate: 2 / 3, unanswered: 1, zero: 0, distribution: [] }],
    students: [{ id: "a", name: "Ava", total: 2, rank: 1 }, { id: "b", name: "Bea", total: 0, rank: 2 }],
    cells: new Map(),
  };
  const onQuestion = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><ThemeProvider>
    <DomainResults hero={{ kicker: "Class", value: 72, suffix: "/ 100", stats: [], legend: [], chartTitle: "Domains" }}
      contestId="exam" data={data} loading={false} views={[]}
      onQuestion={onQuestion} maxTotal={100} coding={false} appealing={new Set()} />
  </ThemeProvider></QueryClientProvider>);
  const ava = await screen.findByRole("button", { name: "Ava" });
  const list = within(ava.closest("ol")!);
  const [avaRow, beaRow] = list.getAllByRole("listitem");
  expect(within(beaRow).getByRole("button", { name: "Bea" })).toBeInTheDocument();
  const zero = within(beaRow).getByRole("button", { name: /Bea · Loops · 0%/ });
  expect(zero).toHaveAttribute("data-grade", "low");
  expect(zero.querySelector("[data-zero] > span")).toHaveStyle({ width: "0%" });
  expect(within(avaRow).getByText("2", { selector: "span:last-child" })).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: /domains.below/ })).toBeNull();
  const score = within(avaRow).getByRole("button", { name: /Ava · Loops · 66.7% · domains.average 33.3%/ });
  expect(score).toHaveAttribute("data-grade", "pass");
  const fill = score.querySelector("[aria-hidden=true] > span");
  expect(fill).toHaveStyle({ width: "66.7%" });
  const pending = within(avaRow).getByRole("button", { name: /Ava · Pending · domains.ungraded/ });
  expect(pending).not.toHaveAttribute("data-grade");
  expect(pending).toHaveTextContent("—");
  fireEvent.click(score);
  expect(ava).not.toHaveAttribute("aria-current");
  expect(fill).toBeVisible();
  expect(score).toHaveAttribute("data-grade", "pass");

  fireEvent.click(ava);
  expect(ava).toHaveAttribute("aria-current", "true");
  expect(screen.getByText("72")).toBeInTheDocument();
  expect(screen.getByText("/ 100")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "domains.backToClass" }));
  expect(ava).not.toHaveAttribute("aria-current");

  const heading = within(screen.getByRole("group", { name: "domains.title" })).getByRole("button", { name: "Loops" });
  fireEvent.click(heading);
  expect(screen.queryByRole("button", { name: /domains.below/ })).toBeNull();
  expect(await screen.findByText("67%")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "F" }));
  expect(onQuestion).toHaveBeenCalledWith("q");
  fireEvent.click(heading);
  expect(screen.queryByRole("button", { name: "F" })).not.toBeInTheDocument();
});
