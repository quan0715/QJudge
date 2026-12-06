import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { QuestionBank } from "@/core/entities/question-bank.entity";
import QuestionBankListScreen from "./QuestionBankListScreen";

const mocks = vi.hoisted(() => ({
  listMine: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({
  listMine: mocks.listMine,
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 7, username: "teacher", role: "teacher" } }),
}));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherWorkspaceFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  StandaloneWorkspaceTopBar: () => null,
}));
vi.mock("../components/CreateBankModal", () => ({
  CreateBankModal: ({
    open,
    onCreated,
  }: {
    open: boolean;
    onCreated: (bank: { id: string }) => void;
  }) =>
    open ? (
      <button type="button" onClick={() => onCreated({ id: "new-bank" })}>
        送出題庫
      </button>
    ) : null,
}));

const bank = (i: number): QuestionBank => ({
  id: `b${i}`,
  name: `題庫 ${i}`,
  description: "",
  icon: "",
  coverUrl: "",
  category: "coding",
  ownerUsername: "teacher",
  questionCount: i,
});

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderScreen = () =>
  render(
    <MemoryRouter initialEntries={["/question-banks"]}>
      <Routes>
        <Route path="/question-banks" element={<QuestionBankListScreen />} />
        <Route path="/question-banks/:bankId" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("QuestionBankListScreen", () => {
  beforeEach(() => {
    mocks.listMine.mockReset();
  });

  it("lists every bank without a show-more control", async () => {
    mocks.listMine.mockResolvedValue(Array.from({ length: 10 }, (_, i) => bank(i + 1)));
    renderScreen();
    for (let i = 1; i <= 10; i += 1) {
      expect(await screen.findAllByText(`題庫 ${i}`)).not.toHaveLength(0);
    }
    expect(screen.queryByText("顯示更多")).toBeNull();
    expect(screen.getByRole("heading", { name: "我的題庫", level: 1 })).toBeInTheDocument();
  });

  it("shows only a title when there are no banks", async () => {
    mocks.listMine.mockResolvedValue([]);
    renderScreen();
    expect(await screen.findByText("尚無題庫")).toBeInTheDocument();
    expect(screen.queryByText("建立題庫以開始整理題目。")).toBeNull();
  });

  it("shows only the load-failed title when listing fails", async () => {
    mocks.listMine.mockRejectedValue(new Error("boom"));
    renderScreen();
    expect(await screen.findByText("載入題庫失敗")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "建立題庫" })).toBeNull();
  });

  it("opens a bank when its card is clicked", async () => {
    mocks.listMine.mockResolvedValue([bank(1)]);
    renderScreen();
    const [card] = await screen.findAllByText("題庫 1");
    fireEvent.click(card);
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent("/question-banks/b1"),
    );
  });

  it("navigates to the new bank after creating one", async () => {
    mocks.listMine.mockResolvedValue([]);
    renderScreen();
    await screen.findByText("尚無題庫");
    fireEvent.click(screen.getAllByRole("button", { name: "建立題庫" })[0]);
    fireEvent.click(screen.getByText("送出題庫"));
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent("/question-banks/new-bank"),
    );
  });
});
