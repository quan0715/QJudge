import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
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
  render(<QueryClientProvider client={new QueryClient()}><ThemeProvider>
    <DomainEditor contestId="exam" questionId="q1" />
  </ThemeProvider></QueryClientProvider>);
  const first = await screen.findByRole("checkbox", { name: "Loops" });
  const second = screen.getByRole("checkbox", { name: "Strings" });
  expect(first).toBeChecked();
  expect(screen.queryByText("domains.choose")).toBeNull();
  expect(screen.queryByText("domains.questionCount")).toBeNull();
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

it("reorders from the keyboard without changing question membership or saving a boundary move", async () => {
  vi.mocked(saveDomainPlan).mockClear();
  render(<QueryClientProvider client={new QueryClient()}><ThemeProvider>
    <DomainEditor contestId="exam" />
  </ThemeProvider></QueryClientProvider>);
  const first = (await screen.findAllByRole("button", { name: "workbench.edit.dragHandle" }))[0];
  fireEvent.keyDown(first, { key: "ArrowUp" });
  expect(saveDomainPlan).not.toHaveBeenCalled();
  fireEvent.keyDown(first, { key: "ArrowDown" });
  await waitFor(() => expect(saveDomainPlan).toHaveBeenCalledWith("exam", {
    revision: 2,
    domains: [{ name: "Strings", questions: ["q2"] }, { name: "Loops", questions: ["q1"] }],
  }));
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Strings");
});

it.each([2, 5])("keeps the comparison legend mounted and exposes it only for a student (%i axes)", count => {
  const rows = Array.from({ length: count }, (_, i) => ({
    name: String(i), rate: 0.8, average: 0.8, count: 1,
  }));
  const select = vi.fn();
  const view = render(<DomainChart rows={rows} onSelect={select} />);
  const key = screen.getByText("domains.personal");
  expect(key.closest('[aria-hidden="true"]')).not.toBeNull();
  view.rerender(<DomainChart rows={rows} onSelect={select} personal />);
  expect(screen.getByText("domains.personal")).toBe(key);
  expect(key.closest('[aria-hidden="true"]')).toBeNull();
  expect(screen.getByText("domains.average")).toBeInTheDocument();
  view.rerender(<DomainChart rows={rows} onSelect={select} />);
  expect(key.closest('[aria-hidden="true"]')).not.toBeNull();
});

it("selects a domain from the radar by pointer or keyboard", () => {
  const longName = "條件判斷與格式驗證";
  const rows = ["A", longName, "C"].map(name => ({ name, rate: 0.5, average: null, count: 1 }));
  const select = vi.fn();
  render(<DomainChart rows={rows} selected="A" onSelect={select} />);
  expect(screen.getByRole("button", { name: "A 50%" })).toHaveAttribute("aria-pressed", "true");
  const label = screen.getByText(longName);
  fireEvent.click(label);
  expect(select).toHaveBeenLastCalledWith(longName);
  fireEvent.keyDown(screen.getByRole("button", { name: "C 50%" }), { key: "Enter" });
  expect(select).toHaveBeenLastCalledWith("C");
});

it("only calls attention to incomplete coverage and leaves the explanation behind the info button", async () => {
  const client = new QueryClient();
  const tile = (id: string) => ({ id, counted: true, score: 10 });
  const view = (ids: string[]) => <QueryClientProvider client={client}><ThemeProvider>
    <DomainEditor contestId="exam" tiles={ids.map(tile)} />
  </ThemeProvider></QueryClientProvider>;
  const { rerender } = render(view(["q1", "q2"]));
  const about = await screen.findByRole("button", { name: "domains.about" });
  expect(about).toHaveAttribute("data-navigation");
  expect(screen.queryByText("domains.unassignedCount")).toBeNull();
  expect(screen.queryByText("domains.purpose")).toBeNull();
  rerender(view(["q1", "q2", "q3"]));
  expect(screen.getByText("domains.unassignedCount")).toBeInTheDocument();
});
