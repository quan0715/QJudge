import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExamEditGuard } from "./ExamEditGuard";

function renderGuard() {
  const onAttempt = vi.fn();
  render(<ExamEditGuard active onAttempt={onAttempt}>
    <button data-navigation>
      <div data-drag-handle data-testid="row-handle" />
      <span>Hello World</span>
    </button>
    <div data-drag-handle data-testid="card-handle" />
  </ExamEditGuard>);
  return onAttempt;
}

it("asks before a drag handle inside a navigation row starts a reorder", () => {
  const onAttempt = renderGuard();
  expect(fireEvent.pointerDown(screen.getByTestId("row-handle"))).toBe(false);
  expect(onAttempt).toHaveBeenCalledWith(screen.getByTestId("row-handle"));
});

it("asks before a standalone drag handle starts a reorder", () => {
  const onAttempt = renderGuard();
  expect(fireEvent.pointerDown(screen.getByTestId("card-handle"))).toBe(false);
  expect(onAttempt).toHaveBeenCalledOnce();
});

it("still lets the row itself navigate", () => {
  const onAttempt = renderGuard();
  expect(fireEvent.pointerDown(screen.getByText("Hello World"))).toBe(true);
  expect(onAttempt).not.toHaveBeenCalled();
});
