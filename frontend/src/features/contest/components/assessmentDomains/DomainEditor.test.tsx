import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { DomainPlan } from "@/core/entities/assessmentDomain.entity";
import { saveDomainPlan } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { DomainEditor } from "./DomainEditor";
import { DomainChart } from "./DomainChart";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainPlan: async () => ({
    revision: 2,
    domains: [{ name: "Loops", questions: ["q1"] }, { name: "Strings", questions: ["q2"] }],
  }),
  saveDomainPlan: vi.fn(async (_id: string, plan: DomainPlan) => ({ ...plan, revision: plan.revision + 1 })),
}));

it("preserves other questions while assigning a second domain, then removes only the selected membership", async () => {
  render(<QueryClientProvider client={new QueryClient()}>
    <DomainEditor contestId="exam" questionId="q1" />
  </QueryClientProvider>);
  const first = await screen.findByRole("checkbox", { name: "Loops" });
  const second = screen.getByRole("checkbox", { name: "Strings" });
  expect(first).toBeChecked();
  fireEvent.click(second);
  await waitFor(() => expect(second).toBeChecked());
  fireEvent.click(first);
  await waitFor(() => expect(first).not.toBeChecked());
  expect(saveDomainPlan).toHaveBeenLastCalledWith("exam", {
    revision: 3,
    domains: [{ name: "Loops", questions: [] }, { name: "Strings", questions: ["q2", "q1"] }],
  });
});

it("uses bars for two assessed domains and does not turn an ungraded domain into a zero", () => {
  const rows = ["A", "B", "C"].map((name, i) => ({ name, rate: i ? 0.5 : 0, average: null, count: 1 }));
  const view = render(<DomainChart rows={rows} />);
  expect(screen.getByRole("img")).toBeInTheDocument();
  view.rerender(<DomainChart rows={[rows[0], rows[1], { ...rows[2], rate: null }]} />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("0%")).toBeInTheDocument();
  expect(screen.queryByText("C")).toBeNull();
});
