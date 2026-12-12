import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExamModals } from "./ExamModals";
import ExamSubmissionProgressModal from "./ExamSubmissionProgressModal";

it("keeps the progress dialog open during submission and allows dismissal after failure", () => {
  const close = vi.fn();
  const state = { open: true, running: true, steps: [], errorMessage: null };
  const view = render(<ExamSubmissionProgressModal state={state} onRequestClose={close} />);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(<ExamSubmissionProgressModal state={{ ...state, running: false, errorMessage: "請重試" }} onRequestClose={close} />);
  expect(screen.getByText("請重試")).toBeVisible();
  fireEvent.click(screen.getByRole("button"));
  expect(close).toHaveBeenCalledOnce();
});

it("prevents repeat recovery requests and only continues after the unlock action", () => {
  const onWebcamReacquire = vi.fn();
  const onUnlockContinue = vi.fn();
  const props = { onWebcamReacquire, onUnlockContinue, showUnlockNotification: false };
  const view = render(<ExamModals {...props} recoverySource="webcam" isRequestingWebcam />);
  expect(screen.getByTestId("exam-webcam-recovery-btn")).toBeDisabled();
  view.rerender(<ExamModals {...props} recoverySource="webcam" />);
  fireEvent.click(screen.getByTestId("exam-webcam-recovery-btn"));
  expect(onWebcamReacquire).toHaveBeenCalledOnce();
  view.rerender(<ExamModals {...props} showUnlockNotification />);
  expect(onUnlockContinue).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("exam-unlock-continue-btn"));
  expect(onUnlockContinue).toHaveBeenCalledOnce();
});
