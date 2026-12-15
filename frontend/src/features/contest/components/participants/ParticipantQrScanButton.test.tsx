import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";

const mocks = vi.hoisted(() => ({
  onDetected: null as null | ((raw: string) => void),
  showToast: vi.fn(),
  parse: vi.fn(),
  record: vi.fn(),
}));

vi.mock("../../contexts", () => ({ useContestAdmin: () => ({ refreshParticipants: vi.fn() }) }));
vi.mock("@/infrastructure/api/repositories/attendance.repository", () => ({ createAttendanceEvent: mocks.record }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock("@/features/contest/screens/attendance/hooks/useCameraStream", () => ({
  useCameraStream: () => ({ videoRef: { current: null }, setVideoElement: vi.fn(), cameraState: "ready", cameraError: "" }),
}));
vi.mock("@/features/contest/screens/attendance/hooks/useQrScanner", () => ({
  useQrScanner: ({ onDetected }: { onDetected: (raw: string) => void }) => {
    mocks.onDetected = onDetected;
    return "waiting";
  },
}));
vi.mock("@/features/contest/attendance/attendanceQr", () => ({ parseStudentLocatorQrValue: mocks.parse }));

import ParticipantQrScanButton from "./ParticipantQrScanButton";

const participants = ["7", "8"].map(userId => ({
  userId, username: "s" + userId, examStatus: "not_started", checkInState: "missing",
} as ContestParticipant));

beforeEach(() => {
  mocks.showToast.mockClear();
  mocks.record.mockReset().mockResolvedValue({});
  mocks.parse.mockReset();
});

const open = (onSelect = vi.fn()) => {
  render(<ParticipantQrScanButton contestId="c1" participants={participants} onSelect={onSelect}
    renderTrigger={(label, start) => <button onClick={start}>{label}</button>} />);
  fireEvent.click(screen.getByRole("button", { name: "掃描學生 QR" }));
  return onSelect;
};

describe("ParticipantQrScanButton", () => {
  it("selects the participant for a valid code of this contest", () => {
    mocks.parse.mockReturnValue({ contestId: "c1", userId: "7" });
    const onSelect = open();
    act(() => mocks.onDetected?.("qr"));
    fireEvent.click(screen.getByText("rollCall.details"));
    expect(onSelect).toHaveBeenCalledWith("7");
  });

  it("rejects a code from another contest", () => {
    mocks.parse.mockReturnValue({ contestId: "other", userId: "7" });
    const onSelect = open();
    act(() => mocks.onDetected?.("qr"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("rollCall.invalid")).toBeVisible();
  });

  it("confirms two different students without closing and ignores a held card", async () => {
    open();
    for (const userId of ["7", "8"]) {
      mocks.parse.mockReturnValue({ contestId: "c1", userId });
      act(() => { mocks.onDetected?.(userId); });
      expect(mocks.record).toHaveBeenCalledTimes(Number(userId) - 7);
      await act(async () => { fireEvent.click(screen.getByText("rollCall.confirmIn")); });
      expect(mocks.record).toHaveBeenLastCalledWith("c1", expect.objectContaining({
        user_id: userId, purpose: "check_in", mode: "teacher_assisted",
      }));
      act(() => { mocks.onDetected?.(userId); });
      expect(screen.queryByText("rollCall.confirmIn")).toBeNull();
    }
  });

  it("rejects an unknown participant", () => {
    mocks.parse.mockReturnValue({ contestId: "c1", userId: "99" });
    const onSelect = open();
    act(() => mocks.onDetected?.("qr"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("rollCall.notFound")).toBeVisible();
  });
});
