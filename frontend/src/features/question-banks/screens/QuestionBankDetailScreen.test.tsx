import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import QuestionBankDetailScreen from "./QuestionBankDetailScreen";

const mocks = vi.hoisted(() => ({
  getBank: vi.fn(),
  listQuestions: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({
  getBank: mocks.getBank,
  listQuestions: mocks.listQuestions,
  createQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
}));
vi.mock("@/shared/contexts", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/features/question-banks/components/QuestionBankProblemManagementPanel", () => ({
  default: () => null,
}));
vi.mock("@/features/question-banks/components/QuestionBankSettingsGeneralPanel", () => ({
  QuestionBankSettingsGeneralPanel: () => null,
}));
vi.mock("@/features/question-banks/components/ImportInboxModal", () => ({
  ImportInboxModal: () => null,
}));
vi.mock("@/features/question-banks/components/QuestionEditModal", () => ({
  default: () => null,
}));

describe("QuestionBankDetailScreen", () => {
  beforeEach(() => {
    mocks.getBank.mockResolvedValue({
      id: "b1",
      name: "演算法題庫",
      description: "",
      icon: "",
      coverUrl: "",
      category: "coding",
      questionCount: 0,
    });
    mocks.listQuestions.mockResolvedValue([]);
  });

  it("links the breadcrumb back to the question bank list", async () => {
    render(
      <MemoryRouter initialEntries={["/question-banks/b1"]}>
        <Routes>
          <Route path="/question-banks/:bankId" element={<QuestionBankDetailScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: "我的題庫" });
    expect(link).toHaveAttribute("href", "/question-banks");
  });
});
