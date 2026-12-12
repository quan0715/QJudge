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

vi.mock("@/features/contest/components/workspace/StudentExamWorkspace", () => ({
  StudentExamWorkspace: ({ children }: { children: React.ReactNode }) => (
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
  it.each(["", "/solve", "/solve/a", "/report"])("uses the exam shell for the exam page, solve and the report (%s)", suffix => {
    renderPath("/classrooms/c1/contest/x" + suffix);
    expect(screen.getByTestId("exam-shell")).toBeVisible();
  });

  it("omits the app sidebar on /classrooms/:id and /classrooms/:id/", () => {
    const first = renderPath("/classrooms/c1");
    expect(screen.getByTestId("workspace-shell")).toHaveAttribute("data-omit-sidebar", "true");
    first.unmount();

    renderPath("/classrooms/c1/");
    expect(screen.getByTestId("workspace-shell")).toHaveAttribute("data-omit-sidebar", "true");
  });

  it("keeps the app sidebar on contest admin and question banks", () => {
    const first = renderPath("/classrooms/c1/contest/x/admin");
    expect(screen.getByTestId("workspace-shell")).toHaveAttribute("data-omit-sidebar", "false");
    first.unmount();

    renderPath("/question-banks");
    expect(screen.getByTestId("workspace-shell")).toHaveAttribute("data-omit-sidebar", "false");
  });
});
