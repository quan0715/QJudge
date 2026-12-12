import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import AttendanceProjectionScreen from "./AttendanceProjectionScreen";

const fixture = vi.hoisted(() => ({
  contest: { name: "實體期末考", seatingEnabled: true, attendanceCheckEnabled: true },
  seatProjection: vi.fn(async () => ({
    grid: [["林同學", null, "許同學"], ["", null, ""]],
    version: 1,
  })),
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

it("switches from check-in to a name-and-number chart without displaying a QR or an aisle as a seat", async () => {
  openProjection();
  expect(await screen.findByText("789123")).toBeVisible();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
  const toolbar = screen.getByRole("navigation", { name: "考試簽到簽退" });
  const qr = screen.getByRole("button", { name: "seating.projectionQr" });
  const seats = screen.getByRole("button", { name: "seating.projection" });
  expect(toolbar).toContainElement(qr);
  expect(qr).toHaveAttribute("aria-pressed", "true");
  expect(toolbar).toContainElement(screen.getByRole("link", { name: "回管理介面" }));
  expect(toolbar).toContainElement(screen.getByRole("button", { name: "進入全螢幕" }));
  fireEvent.click(seats);
  expect(seats).toHaveAttribute("aria-pressed", "true");
  expect(qr).toHaveAttribute("aria-pressed", "false");
  expect(await screen.findByText("林同學")).toBeVisible();
  expect(screen.getByText("1-3")).toBeVisible();
  expect(screen.queryByText("1-2")).not.toBeInTheDocument();
  expect(screen.queryByText("789123")).not.toBeInTheDocument();
  expect(fixture.seatProjection).toHaveBeenCalledWith("exam");
  fireEvent.click(screen.getByRole("button", { name: "seating.projectionQr" }));
  expect(await screen.findByText("789123")).toBeVisible();
  expect(screen.queryByText("林同學")).not.toBeInTheDocument();
});

it("shows the seating projection even if the exam does not require QR attendance", async () => {
  fixture.contest.attendanceCheckEnabled = false;
  openProjection();
  expect(await screen.findByText("林同學")).toBeVisible();
  expect(screen.queryByRole("button", { name: "seating.projectionQr" })).not.toBeInTheDocument();
});

it("does not load the seating chart if it is turned off, even via the direct seating link", async () => {
  fixture.contest.seatingEnabled = false;
  openProjection("?view=seating");
  expect(await screen.findByText("789123")).toBeVisible();
  expect(fixture.seatProjection).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "seating.projection" })).not.toBeInTheDocument();
});
