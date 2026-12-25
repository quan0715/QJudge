import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import { CreateBankModal } from "./CreateBankModal";
import { ImportInboxModal } from "./ImportInboxModal";
import { SaveToBankModal } from "./SaveToBankModal";
import QuestionEditModal from "./QuestionEditModal";

const api = vi.hoisted(() => ({
  create: vi.fn(), listMine: vi.fn(), listInbox: vi.fn(), ingestInbox: vi.fn(),
}));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => api);
vi.mock("@/shared/contexts", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./CodingQuestionEditPanel", () => ({ default: () => null }));
vi.mock("./ExamQuestionEditPanel", () => ({ default: () => null }));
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
    api.listInbox.mockResolvedValue({ exam: ["A", "B"].map(sourceId => ({
      sourceId, title: sourceId, sourceType: "exam_question", questionType: "single_choice",
    })) });
    const onIngested = vi.fn();
    render(<ImportInboxModal open onClose={vi.fn()} bankId="bank" bankCategory="exam" onIngested={onIngested} />);
    const boxes = await screen.findAllByRole("checkbox");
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

  it("keeps the editor open and duplicates only after confirmation", async () => {
    const duplicate = vi.fn();
    const close = vi.fn();
    const question = { questionType: "coding", title: "DFS" } as BankQuestion;
    render(<QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={question}
      onRequestClose={close} onDelete={vi.fn()} onDuplicate={duplicate} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /其他/ }));
    fireEvent.click(await screen.findByRole("button", { name: "複製題目" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(duplicate).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "複製題目" }));
    expect(duplicate).toHaveBeenCalledWith(question);
    expect(close).not.toHaveBeenCalled();
  });

  it("returns focus to the coding editor on cancel and deletes only after confirmation", async () => {
    const close = vi.fn();
    const remove = vi.fn();
    const question = { questionType: "coding", title: "DFS" } as BankQuestion;
    render(<QuestionEditModal open bank={{ id: "b" } as QuestionBank} question={question}
      onRequestClose={close} onDelete={remove} onDuplicate={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /其他/ }));
    const trigger = await screen.findByRole("button", { name: "刪除題目" });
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
