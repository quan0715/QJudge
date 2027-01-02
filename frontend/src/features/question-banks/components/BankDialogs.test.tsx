import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import { CreateBankModal } from "./CreateBankModal";
import { ImportInboxModal } from "./ImportInboxModal";
import { SaveToBankModal } from "./SaveToBankModal";
import QuestionEditModal from "./QuestionEditModal";

const api = vi.hoisted(() => ({
  updateQuestion: vi.fn(), create: vi.fn(), listMine: vi.fn(), listInbox: vi.fn(), ingestInbox: vi.fn(),
}));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => api);
vi.mock("@/shared/contexts", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/features/contest/components/admin/examEditor/CodingContentTab", () => ({ default: () => null }));
vi.mock("@/shared/ui/problem/ProblemPreview", () => ({ default: () => null }));
vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({ default: () => null }));

describe("question bank dialogs", () => {
  it("requires a title and submits the trimmed name", async () => {
    const created = vi.fn();
    api.create.mockResolvedValue({ id: "bank" });
    render(<CreateBankModal open onClose={vi.fn()} onCreated={created} />);
    const [title] = screen.getAllByRole("textbox");
    const submit = screen.getByRole("button", { name: "button.create" });
    expect(submit).toBeDisabled();
    fireEvent.change(title, { target: { value: "  Algorithms  " } });
    fireEvent.click(submit);
    await waitFor(() => expect(created).toHaveBeenCalledWith({ id: "bank" }));
    expect(api.create).toHaveBeenCalledWith({ name: "Algorithms", description: "", category: "coding" });
  });

  it("submits only checked exam drafts", async () => {
    const contestName = "資料結構與演算法 · 期中考第二梯次";
    api.listInbox.mockResolvedValue({ exam: ["A", "B"].map(sourceId => ({
      sourceId, title: sourceId, sourceType: "exam_question", questionType: "single_choice",
      ...(sourceId === "A" && { contestName, score: 0 }),
    })) });
    const onIngested = vi.fn();
    render(<ImportInboxModal open onClose={vi.fn()} bankId="bank" bankCategory="exam" onIngested={onIngested} />);
    const boxes = await screen.findAllByRole("checkbox");
    expect(screen.getByTitle(contestName)).toHaveTextContent(contestName);
    expect(screen.getByTitle(contestName).closest('[data-variant="block"]')).toBeInTheDocument();
    expect(screen.getByText("0 pt").closest("[data-tone]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "全選" }));
    expect(boxes[1]).toBeChecked();
    fireEvent.click(boxes[0]);
    fireEvent.click(screen.getByRole("button", { name: /收錄到題庫.*1/ }));
    await waitFor(() => expect(onIngested).toHaveBeenCalledOnce());
    expect(api.ingestInbox).toHaveBeenLastCalledWith({
      targetBankId: "bank", items: [{ sourceType: "exam_question", sourceId: "B" }],
    });
  });

  it("offers only matching destination banks", async () => {
    api.listMine.mockResolvedValue([
      { id: "a", category: "exam", name: "Exam" },
      { id: "b", category: "coding", name: "Coding" },
    ]);
    render(<SaveToBankModal open sourceType="problem" sourceId="p" sourceTitle="DFS" onClose={vi.fn()} />);
    const modal = screen.getByTestId("save-to-bank-modal");
    await within(modal).findByText("Coding");
    expect(within(modal).queryByText("Exam")).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "確認" }));
    await waitFor(() => expect(api.ingestInbox).toHaveBeenLastCalledWith({
      targetBankId: "b", items: [{ sourceType: "problem", sourceId: "p" }],
    }));
  });

  const paper = {
    questionType: "exam", title: "Queue", bankItemId: "q", prompt: "FIFO?",
    options: ["A", "B"], correctAnswer: 0, metadata: { question_type: "single_choice", tags: ["DS"] },
  } as BankQuestion;

  function openPaper() {
    const close = vi.fn();
    const saved = vi.fn();
    render(<MemoryRouter><QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={paper}
      onRequestClose={close} onDelete={vi.fn()} onDuplicate={vi.fn()} onSaved={saved} /></MemoryRouter>);
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: /收錄到題庫/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "B" }));
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    return { close, saved };
  }

  it("flushes the paper draft to its bank before closing without overwriting scores", async () => {
    const row = { ...paper, correctAnswer: 1 };
    api.updateQuestion.mockResolvedValueOnce(row);
    const { close, saved } = openPaper();
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(api.updateQuestion).toHaveBeenCalledWith("b", "q", {
      question_type: "exam", prompt: paper.prompt, options: paper.options,
      correct_answer: 1, metadata: paper.metadata,
    });
    expect(saved).toHaveBeenCalledWith(row);
  });

  it("keeps a failed paper draft and retries it after canceling discard", async () => {
    api.updateQuestion.mockRejectedValueOnce(new Error("offline"));
    const { close } = openPaper();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
    expect(close).not.toHaveBeenCalled();
    expect(await screen.findByRole("radio", { name: "B" })).toBeChecked();
    api.updateQuestion.mockResolvedValueOnce({ ...paper, correctAnswer: 1 });
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
  });

  it("uses the shared coding tabs and saves the changed title before duplication", async () => {
    const duplicate = vi.fn();
    const question = { questionType: "coding", bankItemId: "item", title: "DFS" } as BankQuestion;
    const row = { ...question, title: "BFS" };
    api.updateQuestion.mockResolvedValueOnce(row);
    render(<MemoryRouter><QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={question}
      onRequestClose={vi.fn()} onDelete={vi.fn()} onDuplicate={duplicate} onSaved={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText("測試資料")).toBeInTheDocument();
    expect(screen.getByText("預覽")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "題目標題" }), { target: { value: "BFS" } });
    fireEvent.click(screen.getByRole("button", { name: "複製這題" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "複製題目" }));
    await waitFor(() => expect(duplicate).toHaveBeenCalledWith(row));
    expect(api.updateQuestion).toHaveBeenCalledWith("b", "item", expect.objectContaining({ title: "BFS" }));
  });

  it("keeps the editor open and duplicates only after confirmation", async () => {
    const duplicate = vi.fn();
    const close = vi.fn();
    const question = { questionType: "coding", title: "DFS" } as BankQuestion;
    render(<MemoryRouter><QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={question}
      onRequestClose={close} onDelete={vi.fn()} onDuplicate={duplicate} onSaved={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "複製這題" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(duplicate).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "複製題目" }));
    await waitFor(() => expect(duplicate).toHaveBeenCalledWith(question));
    expect(close).not.toHaveBeenCalled();
  });

  it("returns focus to the coding editor on cancel and deletes only after confirmation", async () => {
    const close = vi.fn();
    const remove = vi.fn();
    const question = { questionType: "coding", title: "DFS" } as BankQuestion;
    render(<MemoryRouter><QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={question}
      onRequestClose={close} onDelete={remove} onDuplicate={vi.fn()} onSaved={vi.fn()} /></MemoryRouter>);
    const trigger = await screen.findByRole("button", { name: "刪除這題" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "取消" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(close).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "刪除" }));
    expect(remove).toHaveBeenCalledWith(question);
  });
});
