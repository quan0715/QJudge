import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import SeatingWorkbench from "./SeatingWorkbench";

const { participants, getSeatPlan, saveSeatPlan } = vi.hoisted(() => ({
  participants: [
    { userId: "a", username: "A", displayName: "林同學", examStatus: "not_started", checkInState: "pending", violationCount: 0 },
    { userId: "b", username: "B", displayName: "陳同學", examStatus: "submitted", checkInState: "confirmed", violationCount: 1 },
  ] as ContestParticipant[],
  getSeatPlan: vi.fn(),
  saveSeatPlan: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));
vi.mock("@/features/contest/contexts", () => ({
  useContestAdmin: () => ({ participants, participantsLoaded: true, participantsStale: false }),
}));
vi.mock("@/infrastructure/api/repositories", () => ({ getSeatPlan, saveSeatPlan }));

beforeEach(() => {
  vi.resetAllMocks();
  getSeatPlan.mockResolvedValue({ grid: [["a", "b"]], version: 7 });
});

it("saves a new aisle without changing either existing assignment", async () => {
  const grid = [["a", null, "b"]];
  saveSeatPlan.mockResolvedValueOnce({ grid, version: 8 });
  render(<SeatingWorkbench contestId="exam" editing />);
  fireEvent.click(await screen.findByRole("button", { name: "1 · seating.addColumn" }));
  fireEvent.click(screen.getByRole("button", { name: "seating.save" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "seating.save" })).toBeDisabled());
  expect(saveSeatPlan).toHaveBeenCalledWith("exam", { grid, doors: { front: "right", rear: "right" }, version: 7 });
  fireEvent.click(screen.getByRole("tab", { name: "seating.assign" }));
  expect(screen.getByRole("button", { name: "1-3 · 陳同學" })).toBeVisible();
});

it("shows check-in, submission and warning separately and opens the occupied student's detail", async () => {
  const openStudent = vi.fn();
  render(<ExamWorkspaceSlots.Provider value={{
    actionHost: null, registerBeforeLeave: () => () => {}, requestStep: vi.fn(), openStudent,
  }}><SeatingWorkbench contestId="exam" editing={false} /></ExamWorkspaceSlots.Provider>);
  expect(await screen.findByRole("button", { name: "1-1 · 林同學 · seating.states.pending" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "1-2 · 陳同學 · seating.states.submitted · seating.alert" }));
  expect(openStudent).toHaveBeenCalledWith("b");
});

it("keeps the layout anonymous, skips blocked seats and restores displaced students with undo", async () => {
  render(<SeatingWorkbench contestId="exam" editing />);
  await screen.findByRole("tab", { name: "seating.layout" });
  expect(screen.queryByText("林同學")).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "seating.blocked" }));
  fireEvent.click(screen.getByRole("button", { name: "1-1 · seating.desks" }));
  expect(screen.queryByText("林同學")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "seating.assign" }));
  expect(screen.getByRole("button", { name: "1-1 · seating.blocked" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "林同學" })).toBeVisible();
  expect(screen.getByRole("button", { name: "seating.auto" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "seating.undo" }));
  expect(screen.getByRole("button", { name: "1-1 · 林同學" })).toBeVisible();
});

it("sends both right-hand doors after undoing a saved change to a legacy plan", async () => {
  saveSeatPlan.mockImplementation(async (_, plan) => ({ ...plan, version: plan.version + 1 }));
  render(<SeatingWorkbench contestId="exam" editing />);
  const front = await screen.findByRole("combobox", { name: "seating.frontDoor" });
  fireEvent.change(front, { target: { value: "none" } });
  const save = screen.getByRole("button", { name: "seating.save" });
  fireEvent.click(save);
  await waitFor(() => expect(front).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "seating.undo" }));
  fireEvent.click(save);
  await waitFor(() => expect(front).toBeEnabled());
  expect(saveSeatPlan).toHaveBeenLastCalledWith("exam", {
    grid: [["a", "b"]], doors: { front: "right", rear: "right" }, version: 8,
  });
});
