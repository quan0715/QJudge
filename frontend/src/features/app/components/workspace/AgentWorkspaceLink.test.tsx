import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { httpClient } from "@/infrastructure/api/http.client";
import { AgentWorkspaceLink } from "./AgentWorkspaceLink";

const auth = vi.hoisted(() => ({ role: "teacher" }));
const right = vi.hoisted(() => ({ isAllowed: true, isDisabled: false }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 7, role: auth.role } }) }));
vi.mock("@/features/app/contexts/WorkspaceContext", () => ({ useWorkspace: () => ({ right }) }));

afterEach(() => {
  auth.role = "teacher";
  right.isAllowed = true;
  right.isDisabled = false;
  vi.restoreAllMocks();
});

function Address() {
  const { pathname, search } = useLocation();
  return <output>{pathname}{search}</output>;
}

function open({ path = "/classrooms", classroomId, compact = false, allowed = true }: {
  path?: string; classroomId?: string; compact?: boolean; allowed?: boolean;
} = {}) {
  const access = vi.spyOn(httpClient, "get").mockResolvedValue(Response.json({ allowed }));
  const close = vi.fn();
  const client = new QueryClient();
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>
        <AgentWorkspaceLink classroomId={classroomId} row={{ className: "row", compact }} closeDrawer={close} />
        <Address />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { access, close, client };
}

it.each(["admin", "teacher"])("opens the selected classroom from a compact %s sidebar", async (role) => {
  auth.role = role;
  const classroomId = crypto.randomUUID();
  const { access, close } = open({ classroomId, compact: true });
  const link = await screen.findByRole("link", { name: "小米工作台" });
  expect(access).toHaveBeenCalledWith("/api/v1/ai/agent-session/access/", expect.anything());
  expect(link).toHaveAttribute("title", "小米工作台");
  fireEvent.click(link);
  expect(close).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveTextContent("/agent?workbench=exam&classroom=" + classroomId);
});

it("offers the main workspace from full-page chat even though that page closes its chat panel", async () => {
  right.isDisabled = true;
  open({ path: "/chat?ai_session_id=other" });
  const link = await screen.findByRole("link", { name: "小米工作台" });
  expect(link).toHaveAttribute("href", "/agent");
});

it("waits for the access decision and respects a refusal", async () => {
  const { client } = open({ allowed: false });
  expect(screen.queryByRole("link")).toBeNull();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.queryByRole("link")).toBeNull();
});

it.each([
  { role: "student", isAllowed: true, isDisabled: false },
  { role: "teacher", isAllowed: false, isDisabled: false },
  { role: "admin", isAllowed: true, isDisabled: true },
])("does not request access when unavailable for $role", ({ role, isAllowed, isDisabled }) => {
  auth.role = role;
  Object.assign(right, { isAllowed, isDisabled });
  const { access } = open();
  expect(access).not.toHaveBeenCalled();
  expect(screen.queryByRole("link")).toBeNull();
});
