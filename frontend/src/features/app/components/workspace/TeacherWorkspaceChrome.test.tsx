import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { DefaultCopilotTranslations } from "@copilot";
import {
  MemoryCopilotModelCatalog,
  MemoryCopilotSessionLocation,
  MemoryCopilotStorage,
  MemoryCopilotTransport,
} from "@copilot/testing";
import { WorkspaceProvider } from "@/features/app/contexts/WorkspaceProvider";
import { QJudgeCopilotBoundary } from "@/features/chatbot/contexts/QJudgeCopilotProvider";
import { AppShell } from "@/shared/ui/kit";
import { TeacherWorkspaceFrame } from "./TeacherWorkspaceChrome";

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "teacher", role: "teacher" } }),
}));

it("retains teacher feedback and a single assistant draft across the sheet and shell breakpoints", async ({ onTestFinished }) => {
  // jsdom does not implement scrolling for the conversation history.
  if (!HTMLElement.prototype.scrollTo) {
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
    onTestFinished(() => { delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo; });
  }
  const sheet = Object.assign(new EventTarget(), { matches: false });
  const phone = Object.assign(new EventTarget(), { matches: false });
  const fallback = Object.assign(new EventTarget(), { matches: false });
  vi.mocked(window.matchMedia).mockImplementation(query =>
    (query.includes("768px") ? sheet : query.includes("672px") ? phone : fallback) as MediaQueryList
  );
  const resize = (width: number) => act(() => {
    sheet.matches = width <= 768;
    phone.matches = width <= 672;
    sheet.dispatchEvent(new Event("change"));
    phone.dispatchEvent(new Event("change"));
  });
  vi.mocked(localStorage.getItem).mockImplementation(key => key === "workspace_right_open" ? "true" : null);
  const transport = new MemoryCopilotTransport();
  const start = vi.spyOn(transport, "startRun");
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <WorkspaceProvider>
          <QJudgeCopilotBoundary
            enabled
            transport={transport}
            location={new MemoryCopilotSessionLocation(null)}
            storage={new MemoryCopilotStorage()}
            translations={new DefaultCopilotTranslations()}
            modelCatalog={new MemoryCopilotModelCatalog([{ id: "fast", displayName: "Fast", isDefault: true }])}
          >
            <TeacherWorkspaceFrame>
              <AppShell sidebar={<nav>課程</nav>}>
                <textarea aria-label="評語" />
              </AppShell>
            </TeacherWorkspaceFrame>
          </QJudgeCopilotBoundary>
        </WorkspaceProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const message = { name: /message|輸入/i };
  const input = await screen.findByRole("textbox", message);
  await waitFor(() => expect(input).toBeEnabled());
  const feedback = screen.getByRole("textbox", { name: "評語" });
  fireEvent.change(feedback, { target: { value: "補充推導" } });
  fireEvent.change(input, { target: { value: "解釋這題" } });

  resize(768);
  const dialog = await screen.findByRole("dialog", { name: "Chat" });
  const mobile = within(dialog).getByRole("textbox", message);
  expect(mobile).toHaveValue("解釋這題");
  resize(672);
  fireEvent.change(mobile, { target: { value: "解釋這題的步驟" } });
  resize(769);
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat" })).toBeNull());
  expect(screen.getByRole("textbox", message)).toHaveValue("解釋這題的步驟");
  expect(screen.getByRole("textbox", { name: "評語" })).toBe(feedback);
  expect(feedback).toHaveValue("補充推導");
  expect(start).not.toHaveBeenCalled();
});
