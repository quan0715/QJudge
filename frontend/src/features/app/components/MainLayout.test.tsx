import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import MainLayout from "./MainLayout";

vi.mock("@/features/chatbot/components/workspace/WorkspaceShell", () => ({
  WorkspaceShell: ({
    omitAppSidebar,
    children,
  }: {
    omitAppSidebar?: boolean;
    children: React.ReactNode;
  }) => (
    <div data-testid="workspace-shell" data-omit-sidebar={String(Boolean(omitAppSidebar))}>
      {children}
    </div>
  ),
}));

vi.mock("@/features/contest/components/layout/ExamWorkspaceShell", () => ({
  ExamWorkspaceShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="exam-shell">{children}</div>
  ),
}));

const renderPath = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<MainLayout />} />
      </Routes>
    </MemoryRouter>,
  );

describe("MainLayout", () => {
  it.each(["/chat", "/question-banks/b1"])("keeps the app sidebar on %s", path => {
    renderPath(path);
    expect(screen.getByTestId("workspace-shell")).toHaveAttribute("data-omit-sidebar", "false");
  });

  it.each(["", "/", "/solve", "/solve/", "/solve/q1"])("uses the exam workspace on contest route %s", suffix => {
    renderPath("/classrooms/c1/contest/x" + suffix);
    expect(screen.getByTestId("exam-shell")).toBeInTheDocument();
    expect(screen.queryByTestId("workspace-shell")).not.toBeInTheDocument();
  });
});
