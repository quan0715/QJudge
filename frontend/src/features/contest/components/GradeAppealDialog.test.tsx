import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import GradeAppealDialog from "./GradeAppealDialog";
import * as api from "@/infrastructure/api/repositories/gradeAppeals.repository";

vi.mock("@/infrastructure/api/repositories/gradeAppeals.repository");
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, username: "teacher" } }) }));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./exam/AnswerDisplay", () => ({ default: () => <div>Saved answer</div> }));
vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({ default: ({ children }: {children: string}) => <div>{children}</div> }));
const ticket = {
  id: 7, exam_answer: 5, question_id: "q1", question_order: 0, question_prompt: "Explain", student_id: 2,
  student_username: "student", status: "open" as const, created_at: "2026-10-03T00:00:00Z", closed_at: null,
  closed_by: null, last_message_at: "2026-10-03T00:00:00Z", current_score: 6, current_max_score: 10,
  answer_format: "plain_text" as const, answer: { answer: {text:"Answer"}, question_type: "essay" as const, question_options: [], feedback: "Original" },
  messages: [{ id: 1, author_id: 2, author_username: "student", content: "Please review", created_at:"2026-10-03T00:00:00Z" }],
};

it("preserves failed replies and only closes on the separate staff action", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue(ticket);
  vi.mocked(api.sendGradeAppealMessage).mockRejectedValueOnce(new Error("Offline"));
  vi.mocked(api.closeGradeAppeal).mockResolvedValue({...ticket,status:"closed",closed_at:"2026-10-03T01:00:00Z",closed_by:1});
  render(<GradeAppealDialog contestId="c1" appealId={7} managing onClose={vi.fn()} onChanged={vi.fn()} />);
  await screen.findByText("Please review");
  fireEvent.change(screen.getByRole("textbox"),{target:{value:"A reply"}});
  fireEvent.click(screen.getByRole("button",{name:"送出回覆"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"送出回覆"})).not.toBeDisabled());
  expect(screen.getByRole("textbox")).toHaveValue("A reply");
  expect(api.closeGradeAppeal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"結案"}));
  await screen.findByText("此申訴已結案，可查閱對話。",{exact:false});
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("hides cached private content after refresh is denied", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValueOnce(ticket).mockRejectedValueOnce(new Error("成績尚未公布"));
  const view = render(<GradeAppealDialog contestId="c1" appealId={7} managing={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  await screen.findByText("Please review");
  expect(screen.queryByRole("button",{name:"結案"})).not.toBeInTheDocument();
  view.rerender(<GradeAppealDialog contestId="c1" appealId={7} refreshKey={1} managing={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  await screen.findByText("成績尚未公布");
  expect(screen.queryByText("Please review")).not.toBeInTheDocument();
});

it("keeps a draft when another tab already created the ticket", async () => {
  vi.mocked(api.createGradeAppeal).mockResolvedValue({ ...ticket, created: false });
  render(<GradeAppealDialog contestId="c1" answerId={5} managing={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  fireEvent.change(screen.getByRole("textbox"), {target:{value:"My unsent explanation"}});
  fireEvent.click(screen.getByRole("button", {name:"送出申訴"}));
  await screen.findByText("Please review");
  expect(screen.getByRole("textbox")).toHaveValue("My unsent explanation");
});


it("keeps complete original context and group identity after opening an existing appeal", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue({ ...ticket, question_label: "1(b)", question_prompt: "Child only", answer: { ...ticket.answer, question_prompt: "Shared rules\n\nOriginal child" } });
  render(<GradeAppealDialog contestId="c1" appealId={7} managing={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  expect(await screen.findByRole("heading", { name: "成績申訴 · 1(b)." })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "申訴題目與作答" })).toHaveTextContent("Shared rules");
  expect(screen.getByText("Saved answer")).toBeInTheDocument();
  expect(screen.queryByText("Child only")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Please recheck the original answer" } });
  vi.mocked(api.sendGradeAppealMessage).mockResolvedValue({ ...ticket, messages: [...ticket.messages, { ...ticket.messages[0], id: 2, content: "Please recheck the original answer" }] });
  fireEvent.click(screen.getByRole("button", { name: "送出說明" }));
  await waitFor(() => expect(api.sendGradeAppealMessage).toHaveBeenCalledWith("c1", 7, "Please recheck the original answer"));
});

it("requires a reason to reopen the same closed appeal and preserves its conversation", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue({ ...ticket, status: "closed", closed_at: "2026-10-03T01:00:00Z", closed_by: 1 });
  vi.mocked(api.reopenGradeAppeal).mockResolvedValue({ ...ticket, messages: [...ticket.messages, { ...ticket.messages[0], id: 2, content: "Still unclear" }] });
  const changed = vi.fn();
  render(<GradeAppealDialog contestId="c1" appealId={7} managing={false} onClose={vi.fn()} onChanged={changed} />);
  await screen.findByText("Please review");
  const reopen = screen.getByRole("button", { name: "重新開啟申訴" });
  expect(reopen).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: "重開理由" }), { target: { value: "Still unclear" } });
  fireEvent.click(reopen);
  await waitFor(() => expect(api.reopenGradeAppeal).toHaveBeenCalledWith("c1", 7, "Still unclear"));
  expect(await screen.findByText("Still unclear")).toBeInTheDocument();
  expect(screen.getByText("Please review")).toBeInTheDocument();
  expect(screen.getByText("未結案")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "送出說明" })).toBeDisabled();
  expect(changed).toHaveBeenCalledOnce();
});

it("retains the reopen reason after a failed request", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue({ ...ticket, status: "closed" });
  vi.mocked(api.reopenGradeAppeal).mockRejectedValueOnce(new Error("Offline"));
  render(<GradeAppealDialog contestId="c1" appealId={7} managing={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  await screen.findByText("Please review");
  fireEvent.change(screen.getByRole("textbox", { name: "重開理由" }), { target: { value: "My reason" } });
  fireEvent.click(screen.getByRole("button", { name: "重新開啟申訴" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "重新開啟申訴" })).not.toBeDisabled());
  expect(screen.getByRole("textbox")).toHaveValue("My reason");
});

it("reports a failed load as an alert", async () => {
  vi.mocked(api.getGradeAppeal).mockRejectedValueOnce(new Error("Offline"));
  render(<GradeAppealDialog contestId="c1" appealId={7} managing inline onClose={vi.fn()} onChanged={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
});

it("leaves out the question and answer when the grader already shows them", async () => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue(ticket);
  render(<GradeAppealDialog contestId="c1" appealId={7} managing inline showContext={false} onClose={vi.fn()} onChanged={vi.fn()} />);
  expect(await screen.findByText("Please review")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "申訴題目與作答" })).toBeNull();
  expect(screen.queryByText("Saved answer")).toBeNull();
});


it.each([true, false])("shows the same system entry without a human author (staff=%s)", async managing => {
  vi.mocked(api.getGradeAppeal).mockResolvedValue({
    ...ticket, messages: [...ticket.messages, {
      id: 2, kind: "system", author_id: null, author_username: "hidden", content: "",
      created_at: "2026-10-03T00:01:00Z",
      grade_change: { score: { before: 6, after: 8, max: 10 }, feedback: { before: "Old", after: "Revised" } },
    }],
  });
  render(<GradeAppealDialog contestId="c1" appealId={7} managing={managing} onClose={vi.fn()} onChanged={vi.fn()} />);
  const event = (await screen.findByText("系統")).closest("li");
  expect(event).toHaveTextContent("6.00 → 8.00 / 10.00");
  expect(event).toHaveTextContent("原評語 · Old");
  expect(event).toHaveTextContent("新評語 · Revised");
  expect(event).not.toHaveTextContent("hidden");
  expect(event?.querySelector("img,button")).toBeNull();
});
