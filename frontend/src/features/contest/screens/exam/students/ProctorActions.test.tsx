import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContestDetail, ParticipantDashboard } from "@/core/entities/contest.entity";
import { ProctorActions } from "./ProctorActions";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const state = vi.hoisted(() => ({
  lock: vi.fn(async () => true),
  unlock: vi.fn(async () => true),
}));
vi.mock("../../../hooks/useParticipantActions", () => ({
  useParticipantActions: () => ({
    busy: false,
    unlock: state.unlock,
    reopen: vi.fn(async () => true),
    lock: state.lock,
    updateStatus: vi.fn(async () => true),
    confirmModalProps: { open: false, title: "", body: "", confirmLabel: "", cancelLabel: "", onConfirm: vi.fn(), onCancel: vi.fn() },
  }),
}));

const contest = { id: "e", startTime: "2020-01-01T00:00:00Z", endTime: "2090-01-01T00:00:00Z", permissions: {} } as unknown as ContestDetail;
const dashboard = (examStatus: string, actions: Record<string, unknown> = {}) =>
  ({ participant: { userId: "1", examStatus }, actions: { canEditStatus: true, ...actions } }) as unknown as ParticipantDashboard;

function show(examStatus: string, onModalChange = vi.fn(), actions = {}) {
  render(<ProctorActions classroomId="c" contest={contest} studentId="1" dashboard={dashboard(examStatus, actions)}
    running onChanged={async () => {}} onModalChange={onModalChange} />);
  return onModalChange;
}
afterEach(() => vi.clearAllMocks());

it("offers lock while the exam runs and asks for a reason", () => {
  show("in_progress");
  fireEvent.click(screen.getByRole("button", { name: /proctorActions\.lock/ }));
  fireEvent.change(screen.getByLabelText("proctoringPanel.manualLockReasonLabel"), { target: { value: "離開座位" } });
  const buttons = screen.getAllByRole("button", { name: /proctorActions\.lock/ });
  fireEvent.click(buttons[buttons.length - 1]);
  expect(state.lock).toHaveBeenCalledWith("離開座位");
});

it("offers unlock for a locked student", () => {
  show("locked", vi.fn(), { canUnlock: true });
  expect(screen.getByRole("button", { name: "examWorkspace.students.proctorActions.unlock" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /proctorActions\.lock$/ })).toBeNull();
});

it("reports when a dialog opens", () => {
  const onModalChange = show("in_progress");
  fireEvent.click(screen.getByRole("button", { name: /proctorActions\.lock/ }));
  expect(onModalChange).toHaveBeenLastCalledWith(true);
});

it("lets go of the keys when the lock it was asking about no longer applies", () => {
  const onModalChange = vi.fn();
  const { rerender } = render(<ProctorActions classroomId="c" contest={contest} studentId="1" dashboard={dashboard("in_progress")}
    running onChanged={async () => {}} onModalChange={onModalChange} />);
  fireEvent.click(screen.getByRole("button", { name: /proctorActions\.lock/ }));
  rerender(<ProctorActions classroomId="c" contest={contest} studentId="1" dashboard={dashboard("submitted", { canEditStatus: false })}
    running onChanged={async () => {}} onModalChange={onModalChange} />);
  expect(onModalChange).toHaveBeenLastCalledWith(false);
});
