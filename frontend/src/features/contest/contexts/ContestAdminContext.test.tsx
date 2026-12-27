import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContestAdminProvider } from "./ContestAdminProvider";
import { useContestAdmin } from "./ContestAdminContext";
import { getContestParticipants, getExamEventFeed } from "@/infrastructure/api/repositories";

vi.mock("@/infrastructure/api/repositories", () => ({
  getContestParticipants: vi.fn(),
  getExamEventFeed: vi.fn(),
}));

function Consumer() {
  const admin = useContestAdmin();
  return <>
    <span>{admin.initialLoading ? "loading" : "ready"}</span>
    <span>{admin.participantsLoaded ? "roster ready" : "roster unknown"}</span>
    <span>{admin.participantsStale ? "stale snapshot" : "no failed refresh"}</span>
    <span>students: {admin.participants.length}</span>
    <span>events: {admin.eventFeed.length}</span>
    <button onClick={() => void admin.refreshAdminData()}>refresh</button>
  </>;
}
const view = (loadEvents = false, contestId = "c1") => <MemoryRouter>
  <ContestAdminProvider contestId={contestId} loadEvents={loadEvents}><Consumer /></ContestAdminProvider>
</MemoryRouter>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getContestParticipants).mockResolvedValue([]);
  vi.mocked(getExamEventFeed).mockResolvedValue([]);
});

describe("admin event demand", () => {
  it("does not load the journal on mount or refresh when the panel does not consume events", async () => {
    render(view());
    await screen.findByText("ready");
    fireEvent.click(screen.getByText("refresh"));
    await waitFor(() => expect(getContestParticipants).toHaveBeenCalledTimes(2));
    expect(getExamEventFeed).not.toHaveBeenCalled();
  });

  it("loads when entering an event-consuming panel and stops event refreshes after leaving", async () => {
    const { rerender } = render(view());
    await screen.findByText("ready");
    vi.mocked(getExamEventFeed).mockResolvedValueOnce([{
      incidentKey: "incident-1", eventType: "tab_hidden", priority: 2,
      category: "system", penalized: false, firstAt: "2026-12-12T08:00:00Z",
      lastAt: "2026-12-12T08:00:00Z", count: 1, hasEvidence: false,
      summary: "Tab hidden", source: "exam_event",
    }]);
    rerender(view(true));
    await screen.findByText("events: 1");
    await waitFor(() => expect(getExamEventFeed).toHaveBeenCalledWith("c1", expect.any(AbortSignal)));
    rerender(view(false));
    fireEvent.click(screen.getByText("refresh"));
    await waitFor(() => expect(getContestParticipants).toHaveBeenCalledTimes(2));
    expect(getExamEventFeed).toHaveBeenCalledTimes(1);
  });

  it("loads the selected contest on direct entry and on contest changes", async () => {
    const { rerender } = render(view(true));
    await waitFor(() => expect(getExamEventFeed).toHaveBeenCalledWith("c1", expect.any(AbortSignal)));
    rerender(view(true, "c2"));
    await waitFor(() => expect(getExamEventFeed).toHaveBeenCalledWith("c2", expect.any(AbortSignal)));
  });
});

it("distinguishes a failed initial roster from an empty roster and keeps successful data after refresh failure", async () => {
  const response = [{ userId: "s", examStatus: "submitted" }] as Awaited<ReturnType<typeof getContestParticipants>>;
  vi.mocked(getContestParticipants).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(response).mockRejectedValueOnce(new Error("Offline"));
  render(view());
  await screen.findByText("ready");
  expect(screen.getByText("roster unknown")).toBeVisible();
  fireEvent.click(screen.getByText("refresh"));
  expect(await screen.findByText("roster ready")).toBeVisible();
  expect(screen.getByText("students: 1")).toBeVisible();
  fireEvent.click(screen.getByText("refresh"));
  await screen.findByText("stale snapshot");
  await waitFor(() => expect(getContestParticipants).toHaveBeenCalledTimes(3));
  expect(screen.getByText("roster ready")).toBeVisible();
  expect(screen.getByText("students: 1")).toBeVisible();
  vi.mocked(getContestParticipants).mockResolvedValueOnce([]);
  fireEvent.click(screen.getByText("refresh"));
  expect(await screen.findByText("students: 0")).toBeVisible();
  expect(screen.getByText("no failed refresh")).toBeVisible();
});

it("cancels both roster and journal reads on contest change and unmount", async () => {
  const { rerender, unmount } = render(view(true));
  await screen.findByText("ready");
  const first = vi.mocked(getContestParticipants).mock.calls[0][1];
  expect(first?.aborted).toBe(false);
  expect(vi.mocked(getExamEventFeed).mock.calls[0][1]).toBe(first);
  rerender(view(true, "c2"));
  expect(first?.aborted).toBe(true);
  await screen.findByText("ready");
  const second = vi.mocked(getContestParticipants).mock.calls[1][1];
  expect(second?.aborted).toBe(false);
  unmount();
  expect(second?.aborted).toBe(true);
});
