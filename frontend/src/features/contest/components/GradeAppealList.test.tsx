import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { GradeAppealList } from "./GradeAppealList";
import { isAwaitingStaff, isOpenAppeal } from "../domain/gradeAppeals";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const appeal = (id: number, username: string, extra: Partial<GradeAppeal>): GradeAppeal => ({
  id, exam_answer: id, question_id: "q" + id, question_order: id - 1, question_label: String(id), question_prompt: "",
  student_id: id * 10, student_username: username, status: "open", waiting_for: "staff",
  created_at: "2026-11-01T00:00:00Z", closed_at: null, closed_by: null, last_message_at: "2026-11-0" + id + "T00:00:00Z",
  ...extra,
});
const closed = appeal(3, "closed-student", { status: "closed", waiting_for: null });
const waitingStudent = appeal(2, "waiting-student", { waiting_for: "student" });
const waitingStaff = appeal(1, "waiting-staff", {});

it("lists appeals waiting for staff first, then open disputes, then closed", () => {
  render(<GradeAppealList appeals={[closed, waitingStudent, waitingStaff]} activeId={null} onSelect={vi.fn()} />);
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    expect.stringContaining("waiting-staff"),
    expect.stringContaining("waiting-student"),
    expect.stringContaining("closed-student"),
  ]);
});

it("selects an appeal and marks the active one", () => {
  const onSelect = vi.fn();
  render(<GradeAppealList appeals={[waitingStaff, closed]} activeId={3} onSelect={onSelect} />);
  fireEvent.click(screen.getByRole("button", { name: /waiting-staff/ }));
  expect(onSelect).toHaveBeenCalledWith(waitingStaff);
  expect(screen.getByRole("button", { name: /closed-student/ })).toHaveAttribute("aria-current", "true");
});

it("shows each appeal's question and status", () => {
  render(<GradeAppealList appeals={[waitingStaff]} activeId={null} onSelect={vi.fn()} />);
  expect(screen.getByRole("button", { name: /1\..*gradeAppeal.waitingForStaff/ })).toBeVisible();
});

it("counts only open appeals waiting for staff vs all unclosed disputes", () => {
  expect([closed, waitingStudent, waitingStaff].filter(isAwaitingStaff)).toEqual([waitingStaff]);
  expect([closed, waitingStudent, waitingStaff].filter(isOpenAppeal)).toEqual([waitingStudent, waitingStaff]);
});
