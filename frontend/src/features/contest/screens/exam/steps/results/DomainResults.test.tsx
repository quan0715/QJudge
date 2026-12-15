import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { DomainResults } from "./DomainResults";
import type { ResultsData } from "./resultsModel";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainResults: async () => [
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
  const onStudent = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <DomainResults contestId="exam" data={data} loading={false} views={[]}
      onQuestion={onQuestion} onStudent={onStudent} />
  </QueryClientProvider>);
  expect(await screen.findByText("67%")).toBeInTheDocument();
  expect(within(screen.getByRole("table")).getByText("33.3%")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "F" }));
  expect(onQuestion).toHaveBeenCalledWith("q");
  fireEvent.click(screen.getByRole("button", { name: "Bea" }));
  expect(onStudent).toHaveBeenCalledWith("b");
  fireEvent.click(screen.getByRole("button", { name: "domains.heat" }));
  fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Ava" }));
  expect(screen.getByRole("combobox")).toHaveValue("a");
});
