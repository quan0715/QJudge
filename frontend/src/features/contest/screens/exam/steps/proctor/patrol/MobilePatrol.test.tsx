import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { MobilePatrol } from "./MobilePatrol";

const { unlock, dashboard, record, refresh, getSeatPlan } = vi.hoisted(() => ({
  dashboard: vi.fn(),
  unlock: vi.fn().mockResolvedValue({}),
  record: vi.fn().mockResolvedValue({}),
  refresh: vi.fn().mockResolvedValue(undefined),
  getSeatPlan: vi.fn().mockResolvedValue({ grid: [["7", null, "8"]] }),
}));

const participants = [
  { userId: "7", username: "s7", displayName: "Lin", examStatus: "in_progress", checkInState: "missing" },
  { userId: "8", username: "s8", displayName: "Wu", examStatus: "submitted", checkInState: "missing" },
  { userId: "9", username: "s9", displayName: "Li", examStatus: "submitted", checkInState: "confirmed" },
] as ContestParticipant[];
vi.mock("@/features/contest/contexts", () => ({ useContestAdmin: () => ({ participants, refreshParticipants: refresh }) }));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/infrastructure/api/repositories", () => ({ getSeatPlan, getParticipantDashboard: dashboard, unlockParticipant: unlock }));
vi.mock("@/infrastructure/api/repositories/attendance.repository", () => ({ createAttendanceEvent: record }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it("checks in a submitted student from the seat grid and an active student from the filtered list", async () => {
  const proto = HTMLDialogElement.prototype;
  const { showModal, close } = proto;
  proto.showModal = function () { this.open = true; };
  proto.close = function () { this.open = false; };
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const contest = { id: "c1", name: "Exam", seatingEnabled: true, attendancePatrol: true } as ContestDetail;
  const view = render(<ThemeProvider><MobilePatrol contest={contest} exit={vi.fn()}/></ThemeProvider>);
  try {
    expect(screen.queryByText("Li")).toBeNull();
    click("patrol.seats");
    fireEvent.click(await screen.findByRole("button", { name: "1-3 Wu patrol.waiting" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    click("patrol.note");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Checked ID  " } });
    click("patrol.confirm");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(record).toHaveBeenCalledWith("c1", expect.objectContaining({ purpose: "check_in", user_id: "8", patrol_note: "Checked ID" }));
    click("patrol.list");
    click("patrol.waiting");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "s7" } });
    expect(screen.queryByText("Wu")).toBeNull();
    fireEvent.click(screen.getByText("Lin"));
    expect(screen.queryByRole("textbox")).toBeNull();
    click("patrol.photo");
    click("patrol.cancel");
    click("patrol.confirm");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(record.mock.calls[1][1]).not.toHaveProperty("patrol_note");
    expect(record.mock.calls[1][1]).not.toHaveProperty("patrol_photo");
    expect(record).toHaveBeenLastCalledWith("c1", expect.objectContaining({ purpose: "check_in", user_id: "7" }));
  } finally {
    view.unmount();
    Object.assign(proto, { showModal, close });
  }
});

it.each([false, true])("unlocks a checked-in student without losing the selected seat (wide=%s)", async wide => {
  const media = vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    matches: wide && query === "(min-width: 760px)", addEventListener: vi.fn(), removeEventListener: vi.fn(),
  } as unknown as MediaQueryList));
  const person = { ...participants[0], examStatus: "locked" as const, checkInState: "confirmed" as const, lockReason: "換電腦" };
  const original = participants[0];
  participants[0] = person;
  const exit = vi.fn();
  dashboard.mockResolvedValue({ participant: person, actions: { canUnlock: true, canEditStatus: true } });
  const contest = { id: "c1", name: "Exam", seatingEnabled: true, attendancePatrol: true,
    startTime: "2020-01-01", endTime: "2099-01-01" } as ContestDetail;
  const view = render(<ThemeProvider><MobilePatrol contest={contest} exit={exit}/></ThemeProvider>);
  try {
    if (!wide) fireEvent.click(screen.getByRole("button", { name: "patrol.seats" }));
    fireEvent.click(await screen.findByRole("button", { name: /1-1 Lin patrol.done examStatus.locked/ }));
    expect(screen.getByText("換電腦")).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: /proctorActions.unlock/ }));
    expect(screen.getByText("1-1 · Lin · s7")).toBeVisible();
    dashboard.mockResolvedValue({ participant: { ...person, examStatus: "paused" }, actions: { canEditStatus: true } });
    fireEvent.click(screen.getByRole("button", { name: "participants.unlock" }));
    await waitFor(() => expect(unlock).toHaveBeenCalledWith("c1", 7));
    expect(await screen.findByText("patrol.awaitResume")).toBeVisible();
    expect(exit).not.toHaveBeenCalled();
  } finally {
    participants[0] = original;
    view.unmount();
    media.mockRestore();
  }
});
