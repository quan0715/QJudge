import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { GradeAppealTable } from "./GradeAppealTable";
import { isAwaitingStaff, isOpenAppeal, sortAppeals } from "@/features/contest/domain/gradeAppeals";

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
  expect(sortAppeals([closed, waitingStudent, waitingStaff])).toEqual([waitingStaff, waitingStudent, closed]);
});

it("opens a student or reviews the selected answer from the dashboard", () => {
  const onStudent = vi.fn();
  const onReview = vi.fn();
  render(<GradeAppealTable appeals={[waitingStaff, closed]} onStudent={onStudent} onReview={onReview} />);
  fireEvent.click(screen.getByRole("button", { name: "waiting-staff" }));
  expect(onStudent).toHaveBeenCalledWith(waitingStaff);
  fireEvent.click(screen.getAllByRole("button", { name: "examWorkspace.grade.reviewAppeal" })[1]);
  expect(onReview).toHaveBeenCalledWith(closed);
  expect(screen.getByText("1.")).toBeVisible();
  expect(screen.getByText("gradeAppeal.waitingForStaff")).toBeVisible();
});

it("counts only open appeals waiting for staff vs all unclosed disputes", () => {
  expect([closed, waitingStudent, waitingStaff].filter(isAwaitingStaff)).toEqual([waitingStaff]);
  expect([closed, waitingStudent, waitingStaff].filter(isOpenAppeal)).toEqual([waitingStudent, waitingStaff]);
});
