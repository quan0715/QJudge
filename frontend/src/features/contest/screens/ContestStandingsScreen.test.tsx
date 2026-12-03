import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ContestStandingsScreen from "./ContestStandingsScreen";

const standings = vi.hoisted(() => vi.fn());
vi.mock("@/features/contest/contexts/ContestContext", () => ({
  useContest: () => ({ contest: { id: "e", currentUserRole: "owner" } }),
}));
vi.mock("@/infrastructure/api/repositories/contest.repository", () => ({ getContestStandings: standings }));

it("says nobody has submitted instead of showing an empty board", async () => {
  standings.mockResolvedValue({ problems: [{ id: 1, label: "A", title: "A" }], rows: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><ContestStandingsScreen /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByText("還沒有人提交")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
});
