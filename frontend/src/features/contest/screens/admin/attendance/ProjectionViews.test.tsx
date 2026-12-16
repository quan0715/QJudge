import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import AttendanceProjectionScreen from "./AttendanceProjectionScreen";

const fixture = vi.hoisted(() => ({
  theme: "white",
  contest: { startTime: "2099-01-02T00:00:00Z", endTime: "2099-01-02T02:00:00Z", name: "實體期末考", rules: "請出示學生證", seatingEnabled: true, attendanceCheckEnabled: true },
  seatProjection: vi.fn(async () => ({
    grid: [["林同學", null, "許同學"], ["", null, ""]],
    version: 1,
  })),
}));

vi.mock("@/shared/contexts/ContentLanguageContext", () => ({
  useContentLanguage: () => ({ contentLanguage: "zh-TW", setContentLanguage: vi.fn() }),
}));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: fixture.theme }),
}));
vi.mock("@/features/contest/contexts/ContestContext", () => ({
  useContest: () => ({ contest: fixture.contest }),
}));
vi.mock("@/infrastructure/api/repositories", () => ({
  getSeatProjection: fixture.seatProjection,
}));
vi.mock("@/infrastructure/api/repositories/attendance.repository", () => ({
  getAttendanceQrToken: async () => ({ qrValue: "test-qr", manualCode: "789123", expiresAt: "2099-12-01T00:10:00Z" }),
}));

afterEach(() => {
  vi.useRealTimers();
  fixture.theme = "white";
  fixture.contest.startTime = "2099-01-02T00:00:00Z";
  fixture.contest.seatingEnabled = true;
  fixture.contest.attendanceCheckEnabled = true;
  fixture.seatProjection.mockClear();
});

const path = "/classrooms/:classroomId/contest/:contestId/admin/attendance/projection";
function openProjection(query = "") {
  return render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/classrooms/demo/contest/exam/admin/attendance/projection" + query]}>
      <Routes><Route path={path} element={<AttendanceProjectionScreen />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>);
}

it.each([["white", "light"], ["g100", "dark"]])("scopes the Edu theme to the projection in %s", (theme, mode) => {
  fixture.theme = theme;
  openProjection();
  const page = screen.getByRole("main");
  expect(page).toHaveAttribute("data-pt-root");
  expect(page).toHaveAttribute("data-product", "edu");
  expect(page).toHaveAttribute("data-theme", mode);
  fireEvent.click(screen.getByRole("button", { name: "projection.stop" }));
  expect(screen.getByRole("main")).toHaveAttribute("data-theme", mode);
  expect(screen.queryByRole("button", { name: "projection.search" })).toBeNull();
});

it("keeps the title and timer visible without projecting rules when toggling QR", async () => {
  openProjection();
  expect(screen.queryByText("請出示學生證")).not.toBeInTheDocument();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
  expect(screen.queryByText("789123")).toBeNull();
  const qr = screen.getByRole("button", { name: "QR Code", pressed: false });
  fireEvent.click(qr);
  expect(await screen.findByText("789123")).toBeVisible();
  expect(qr).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("實體期末考")).toBeVisible();
  expect(screen.getByText("距離開始")).toBeVisible();
  expect(screen.queryByText("請出示學生證")).not.toBeInTheDocument();
  fireEvent.click(qr);
  expect(screen.queryByText("789123")).toBeNull();
  expect(screen.queryByText("請出示學生證")).not.toBeInTheDocument();
});

it("keeps codes separate from the seating chart and stops without opening management", async () => {
  openProjection("?view=seating");
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  expect(screen.queryByText("789123")).toBeNull();
  expect(await screen.findByText("林同學")).toBeVisible();
  expect(screen.getByText("1-3")).toBeVisible();
  expect(screen.queryByText("1-2")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "實體期末考" })).toBeNull();
  expect(screen.queryByText("距離開始")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "QR Code" }));
  expect(await screen.findByText("789123")).toBeVisible();
  expect(screen.getByRole("heading", { name: "簽到／簽退" })).toBeVisible();
  expect(screen.queryByText("林同學")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "projection.stop" }));
  expect(screen.queryByText("林同學")).toBeNull();
  expect(screen.queryByText("789123")).toBeNull();
  expect(screen.getByText("projection.stopped")).toBeVisible();
  expect(screen.getByRole("img", { name: "QJudge @Edu" })).toBeVisible();
  expect(screen.queryByRole("tablist")).toBeNull();
});

it("can project just the title and clock", () => {
  fixture.contest.seatingEnabled = false;
  fixture.contest.attendanceCheckEnabled = false;
  openProjection();
  expect(screen.getByText("實體期末考")).toBeVisible();
  expect(screen.getByText("距離開始")).toBeVisible();
  expect(screen.getByText("Powered by")).toBeVisible();
  expect(screen.getByRole("img", { name: "QJudge @Edu" })).toBeVisible();
  expect(screen.queryByRole("tablist")).toBeNull();
  expect(screen.queryByRole("button", { name: "QR Code" })).toBeNull();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
});

it("shows the seating projection even if the exam does not require QR attendance", async () => {
  fixture.contest.attendanceCheckEnabled = false;
  openProjection();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  expect(await screen.findByText("林同學")).toBeVisible();
  expect(screen.queryByRole("button", { name: "QR Code" })).not.toBeInTheDocument();
});

it("does not load the seating chart if it is turned off, even via the direct seating link", async () => {
  fixture.contest.seatingEnabled = false;
  openProjection("?view=seating");
  fireEvent.click(screen.getByRole("button", { name: "QR Code" }));
  expect(await screen.findByText("789123")).toBeVisible();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "seating.projection" })).not.toBeInTheDocument();
});

it("opens directly to the clock during the exam, even with an old chart link", async () => {
  fixture.contest.startTime = "2020-01-01T00:00:00Z";
  openProjection("?view=seating");
  expect(screen.getByText("距離截止")).toBeVisible();
  const seats = screen.getByRole("button", { name: "seating.projection", pressed: false });
  expect(screen.queryByText("789123")).toBeNull();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
  fireEvent.click(seats);
  expect(await screen.findByText("林同學")).toBeVisible();
  expect(screen.queryByText("距離截止")).toBeNull();
  fireEvent.click(seats);
  expect(screen.getByText("距離截止")).toBeVisible();
  expect(screen.queryByText("林同學")).toBeNull();
  expect(screen.getByRole("img", { name: "QJudge @Edu" })).toBeVisible();
});

it("restores the paused seating page after switching to the clock and back", async () => {
  fixture.contest.attendanceCheckEnabled = false;
  const plan = { version: 1, grid: Array.from({ length: 8 }, (_, i) => [String(i + 1) + "號"]) };
  fixture.seatProjection.mockResolvedValueOnce(plan).mockResolvedValueOnce(plan);
  openProjection();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  expect(await screen.findByText("1號")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "projection.pause" }));
  fireEvent.click(screen.getByRole("button", { name: "projection.next" }));
  expect(screen.getByText("5號")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  expect(screen.queryByText("5號")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  expect(await screen.findByText("5號")).toBeVisible();
  expect(screen.getByRole("button", { name: "projection.play" })).toBeVisible();
});

it.each([true, false])("preserves explicitly selected QR on the opening tick (QR %s)", async (qr) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2099-01-01T23:59:59Z"));
  openProjection();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(20); });
  expect(screen.getByText("林同學")).toBeVisible();
  if (qr) {
    fireEvent.click(screen.getByRole("button", { name: "QR Code" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(screen.getByText("789123")).toBeVisible();
  }
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(screen.queryByText("林同學")).toBeNull();
  if (qr) expect(screen.getByText("789123")).toBeVisible();
  else expect(screen.getByText("距離截止")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(20); });
  expect(screen.getByText("林同學")).toBeVisible();
  expect(screen.queryByText("789123")).toBeNull();
});

it("retains the last page during a transient error but clears names on revocation", async () => {
  vi.useFakeTimers();
  openProjection();
  fireEvent.click(screen.getByRole("button", { name: "seating.projection" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(20); });
  fixture.seatProjection.mockRejectedValueOnce({ status: 503 });
  await act(async () => { await vi.advanceTimersByTimeAsync(15020); });
  expect(screen.getByText("林同學")).toBeVisible();
  expect(screen.getByText("projection.stale")).toBeVisible();
  fixture.seatProjection.mockRejectedValueOnce({ status: 403 });
  await act(async () => { await vi.advanceTimersByTimeAsync(15020); });
  expect(screen.queryByText("林同學")).toBeNull();
  expect(screen.getByText("seating.projectionError")).toBeVisible();
});
