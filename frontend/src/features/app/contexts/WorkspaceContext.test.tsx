import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useWorkspace } from "./WorkspaceContext";
import { WorkspaceProvider } from "./WorkspaceProvider";

const auth = vi.hoisted(() => ({ user: { role: "teacher" } }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => auth }));

beforeEach(() => {
  vi.mocked(localStorage.getItem).mockReturnValue(null);
  auth.user.role = "teacher";
});

it("keeps the two panel preferences independent across overlapping disable requests", () => {
  const { result } = renderHook(useWorkspace, { wrapper: WorkspaceProvider });
  expect(result.current.left.isOpen).toBe(true);
  expect(result.current.right.isOpen).toBe(false);
  act(() => {
    result.current.right.open();
    result.current.left.disable("exam");
    result.current.left.disable("chat");
    result.current.left.disable("chat");
  });
  expect(result.current.right.isOpen).toBe(true);
  expect(localStorage.setItem).toHaveBeenCalledWith("workspace_right_open", "true");
  expect(result.current.left.isOpenPreference).toBe(true);
  act(() => result.current.left.enable("chat"));
  expect(result.current.left.isOpen).toBe(false);
  act(() => result.current.left.enable("exam"));
  expect(result.current.left.isOpen).toBe(true);
});

it("blocks a student from opening the assistant even with a saved preference", () => {
  auth.user.role = "student";
  vi.mocked(localStorage.getItem).mockReturnValue("true");
  const { result } = renderHook(useWorkspace, { wrapper: WorkspaceProvider });
  expect(result.current.right.isAllowed).toBe(false);
  expect(result.current.right.isOpen).toBe(false);
  act(() => result.current.right.close());
  act(() => {
    result.current.right.open();
    result.current.right.toggle();
  });
  expect(result.current.right.isOpenPreference).toBe(false);
});
