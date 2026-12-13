import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  fireEvent.click(await screen.findByRole("button", { name: "seating.aisle" }));
  fireEvent.click(screen.getByRole("button", { name: "1 · seating.addColumn" }));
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
  const doors = await screen.findByRole("group", { name: "seating.frontDoor" });
  const front = within(doors).getByRole("button", { name: "seating.doorSide.none" });
  fireEvent.click(front);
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

it("grows the visible edges in either orientation without moving students or filling aisles", async () => {
  getSeatPlan.mockResolvedValue({ grid: [["a", null, "b"], [null, null, null], ["", null, false]], version: 1 });
  render(<SeatingWorkbench contestId="exam" editing />);
  const button = (name: string) => screen.getByRole("button", { name });
  fireEvent.click(await screen.findByRole("button", { name: "seating.growColumn" }));
  fireEvent.click(button("seating.growRow"));
  expect(button("2-4 · seating.aisle")).toBeVisible();
  expect(button("4-2 · seating.aisle")).toBeVisible();
  expect(button("4-4 · seating.desks")).toBeVisible();
  fireEvent.click(button("seating.undo"));
  fireEvent.click(button("seating.undo"));
  fireEvent.click(button("projection.rotate"));
  fireEvent.click(button("seating.growRow"));
  fireEvent.click(button("seating.growColumn"));
  expect(button("3-1 · seating.aisle")).toBeVisible();
  expect(button("1-3 · seating.aisle")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "seating.assign" }));
  expect(screen.queryByRole("button", { name: "seating.growRow" })).toBeNull();
  expect(button("2-2 · 林同學")).toBeVisible();
  expect(button("2-4 · 陳同學")).toBeVisible();
  expect(button("4-4 · seating.blocked")).toBeDisabled();
});

it("keeps the grid within the 40-column limit", async () => {
  getSeatPlan.mockResolvedValue({ grid: [Array(40).fill("")], version: 1 });
  render(<SeatingWorkbench contestId="exam" editing />);
  const grow = await screen.findByRole("button", { name: "seating.growColumn" });
  expect(grow).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(grow);
  expect(screen.getByRole("button", { name: "seating.save" })).toBeDisabled();
});

it("releases a desk, skips the excluded student in auto-fill and restores them to waiting", async () => {
  getSeatPlan.mockResolvedValue({ grid: [["a", null, "", false, 0]], version: 7 });
  saveSeatPlan.mockImplementation(async (_, plan) => ({ ...plan, version: plan.version + 1 }));
  const button = (name: string) => screen.getByRole("button", { name });
  render(<SeatingWorkbench contestId="exam" editing />);
  fireEvent.click(await screen.findByRole("tab", { name: "seating.assign" }));
  fireEvent.click(button("seating.exclude"));
  expect(button("1-1 · seating.empty")).toBeVisible();
  fireEvent.click(button("seating.auto"));
  expect(button("1-1 · 陳同學")).toBeVisible();
  expect(button("1-3 · seating.empty")).toBeVisible();
  expect(button("seating.auto")).toBeDisabled();
  expect(screen.queryByRole("option", { name: "林同學" })).toBeNull();
  expect(screen.queryByText("seating.waiting")).toBeNull();
  fireEvent.click(button("seating.save"));
  await waitFor(() => expect(button("seating.save")).toBeDisabled());
  expect(saveSeatPlan).toHaveBeenCalledWith("exam", expect.objectContaining({
    version: 7, grid: [["b", null, "", false, 0]], excludedUserIds: ["a"],
  }));
  fireEvent.click(button("seating.restoreName"));
  expect(button("林同學")).toBeVisible();
  expect(button("seating.auto")).toBeEnabled();
  fireEvent.click(button("seating.auto"));
  expect(button("1-3 · 林同學")).toBeVisible();
  fireEvent.click(button("seating.save"));
  await waitFor(() => expect(button("seating.save")).toBeDisabled());
  expect(saveSeatPlan).toHaveBeenLastCalledWith("exam", expect.objectContaining({
    version: 8, grid: [["b", null, "a", false, 0]], excludedUserIds: [],
  }));
});

it("keeps batch selections across searches and undoes the entire change in one step", async () => {
  render(<SeatingWorkbench contestId="exam" editing />);
  fireEvent.click(await screen.findByRole("tab", { name: "seating.assign" }));
  const button = (name: string) => screen.getByRole("button", { name });
  fireEvent.click(button("seating.exclusions"));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("checkbox", { name: /林同學/ }));
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "B" } });
  expect(dialog.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(dialog.getByRole("checkbox", { name: /陳同學/ }));
  fireEvent.click(button("seating.applyExclusions"));
  expect(button("1-1 · seating.empty")).toBeVisible();
  expect(button("1-2 · seating.empty")).toBeVisible();
  expect(button("seating.auto")).toBeDisabled();
  fireEvent.click(button("seating.undo"));
  expect(button("1-1 · 林同學")).toBeVisible();
  expect(button("1-2 · 陳同學")).toBeVisible();
  expect(button("seating.save")).toBeDisabled();
});

it("respects saved exclusions when reloading the seating monitor", async () => {
  getSeatPlan.mockResolvedValue({ grid: [["", "b"]], excludedUserIds: ["a"], version: 8 });
  render(<SeatingWorkbench contestId="exam" editing={false} />);
  expect(await screen.findByRole("button", { name: /1-2 · 陳同學/ })).toBeVisible();
  expect(screen.queryByText("seating.waiting")).toBeNull();
  expect(screen.queryByText("林同學")).toBeNull();
});
