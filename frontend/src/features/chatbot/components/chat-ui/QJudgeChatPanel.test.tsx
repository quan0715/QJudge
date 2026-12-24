import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  DefaultCopilotTranslations,
  type CopilotError,
  type CopilotUISlots,
} from "@copilot";
import {
  MemoryCopilotModelCatalog,
  MemoryCopilotSessionLocation,
  MemoryCopilotStorage,
  MemoryCopilotTransport,
} from "@copilot/testing";
import { QJudgeCopilotBoundary } from "@/features/chatbot/contexts/QJudgeCopilotProvider";

import { QJudgeChatPanel } from "./QJudgeChatPanel";
import { qJudgeCopilotSlots } from "./qJudgeCopilotSlots";
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

vi.mock(
  "@/infrastructure/api/repositories/artifact.repository",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/infrastructure/api/repositories/artifact.repository")
    >()),
    listArtifacts: vi.fn().mockResolvedValue([]),
  }),
);

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  });
});

afterAll(() => {
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
});

const renderPanel = (
  transport: MemoryCopilotTransport,
  sessionId: string | null,
  panel: ReactNode,
  modelCatalog = new MemoryCopilotModelCatalog([
    { id: "fast", displayName: "Fast model", isDefault: true },
  ]),
  location = new MemoryCopilotSessionLocation(sessionId),
) =>
  render(
    <QJudgeCopilotBoundary
      enabled
      transport={transport}
      location={location}
      storage={new MemoryCopilotStorage()}
      translations={new DefaultCopilotTranslations()}
      modelCatalog={modelCatalog}
      fallbackModels={[]}
    >
      {panel}
    </QJudgeCopilotBoundary>,
  );

describe("QJudgeChatPanel", () => {
  it("puts flush bar controls on the docked panel instead of its own header", async () => {
    const transport = new MemoryCopilotTransport();
    const onClose = vi.fn();
    renderPanel(transport, null, <QJudgeChatPanel mode="sidebar" docked onClose={onClose} />);

    const bar = await screen.findByRole("toolbar", { name: /小米|AI 助教|chatbotTitle/ });
    expect(within(bar).queryByRole("combobox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /關閉|close/i }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(bar.closest("[data-docked]")).not.toBeNull();
  });

  it("blocks the composer when the catalog has no models", async () => {
    const transport = new MemoryCopilotTransport();
    renderPanel(
      transport,
      null,
      <QJudgeChatPanel mode="full" />,
      new MemoryCopilotModelCatalog([]),
    );

    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    await waitFor(() => expect(input).toBeDisabled());
    expect(screen.getByText(/aiNoModelsConfigured|此站台尚未設定 AI 模型/)).toBeInTheDocument();
  });

  it("lets the user reload the model list after it fails to load", async () => {
    const transport = new MemoryCopilotTransport();
    const catalog = new MemoryCopilotModelCatalog();
    catalog.fail(new Error("AI Service is temporarily unavailable."));
    renderPanel(transport, null, <QJudgeChatPanel mode="full" />, catalog);

    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    await waitFor(() => expect(input).toBeDisabled());

    catalog.replace([{ id: "fast", displayName: "Fast model", isDefault: true }]);
    fireEvent.click(screen.getByRole("button", { name: /retry|重試/i }));

    await waitFor(() => expect(input).not.toBeDisabled());
    expect(screen.queryByText(/aiServiceUnavailable|AI 服務暫時無法使用/)).not.toBeInTheDocument();
  });


  const sendAndFail = async (transport: MemoryCopilotTransport, error: CopilotError) => {
    const session = await transport.createSession();
    const startRun = vi.spyOn(transport, "startRun");
    renderPanel(transport, session.id, <QJudgeChatPanel mode="sidebar" docked />);
    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: "Hi" } });
    fireEvent.click(screen.getByRole("button", { name: /send|送出/i }));
    await waitFor(() => expect(startRun).toHaveBeenCalled());
    const run = await startRun.mock.results[0].value;
    await act(async () => {
      transport.emit(run.id, {
        type: "run-status",
        runId: run.id,
        sessionId: session.id,
        sequence: 1,
        status: "failed",
        error,
      });
    });
  };

  it("tells the docked reader to pick another model when the model is out of quota", async () => {
    await sendAndFail(new MemoryCopilotTransport(), {
      code: "run-failed",
      operation: "subscribe-run",
      recoverable: false,
      message: "The selected AI model has no remaining provider quota.",
      cause: { envelope: { error: { code: "MODEL_QUOTA_EXHAUSTED" } } },
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/aiModelQuotaExhausted|額度/);
    expect(screen.queryByText(/no remaining provider quota/)).toBeNull();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("shows a docked run failure above the composer with a retry", async () => {
    await sendAndFail(new MemoryCopilotTransport(), {
      code: "run-failed",
      operation: "subscribe-run",
      recoverable: false,
      message: "Tool execution failed",
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Tool execution failed");
    expect(within(alert).getByRole("button", { name: /retry|重試/i })).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("shows message and title skeletons while session bootstrap is pending", async () => {
    const transport = new MemoryCopilotTransport();
    const pendingList = deferred<Awaited<ReturnType<typeof transport.listSessions>>>();
    vi.spyOn(transport, "listSessions").mockReturnValueOnce(pendingList.promise);
    const { container } = renderPanel(
      transport,
      null,
      <QJudgeChatPanel mode="sidebar" />,
    );

    expect(screen.getByTestId("chat-title-skeleton")).toBeInTheDocument();
    expect(
      container.querySelector('[class*="skeletonStack"]'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/welcome|歡迎/i)).not.toBeInTheDocument();

    await act(async () => {
      pendingList.resolve([]);
      await pendingList.promise;
    });
    await waitFor(() =>
      expect(screen.queryByTestId("chat-title-skeleton")).not.toBeInTheDocument(),
    );
  });

  it("keeps the skeleton visible while a located session is loading after refresh", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession({ title: "Loaded chat" });
    const pendingSession = deferred<
      Awaited<ReturnType<typeof transport.getSession>>
    >();
    const originalGetSession = transport.getSession.bind(transport);
    const getSession = vi
      .spyOn(transport, "getSession")
      .mockImplementation((id, options) =>
        id === session.id
          ? pendingSession.promise
          : originalGetSession(id, options),
      );
    const location = new MemoryCopilotSessionLocation(session.id);
    const { container } = renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="full" />,
      new MemoryCopilotModelCatalog(),
      location,
    );

    await waitFor(() =>
      expect(getSession).toHaveBeenCalledWith(
        session.id,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    expect(screen.getByTestId("chat-title-skeleton")).toBeInTheDocument();
    expect(
      container.querySelector('[class*="skeletonStack"]'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/welcome|歡迎/i)).not.toBeInTheDocument();

    await act(async () => {
      pendingSession.resolve(session);
      await pendingSession.promise;
    });
    await waitFor(() =>
      expect(screen.queryByTestId("chat-title-skeleton")).not.toBeInTheDocument(),
    );
  });

  it("does not create from the new-task button and creates on first send", async () => {
    const transport = new MemoryCopilotTransport();
    const existing = await transport.createSession({ title: "Existing" });
    const createSession = vi.spyOn(transport, "createSession");
    const startRun = vi.spyOn(transport, "startRun");
    const location = new MemoryCopilotSessionLocation(existing.id);
    const { container } = renderPanel(
      transport,
      existing.id,
      <QJudgeChatPanel mode="full" />,
      new MemoryCopilotModelCatalog([
        { id: "fast", displayName: "Fast model", isDefault: true },
      ]),
      location,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: /addComment|新增/i }),
    );
    expect(createSession).not.toHaveBeenCalled();
    await waitFor(() => expect(location.get()).toBeNull());
    expect(
      container.querySelector('input[class*="renameInput"]'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /history|歷史/i })).toHaveTextContent("ui.newTask");

    const input = screen.getByRole("textbox", { name: /message|輸入/i });
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: "First embedded message" } });
    fireEvent.click(screen.getByRole("button", { name: /send|送出/i }));

    await waitFor(() => expect(createSession).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(startRun).toHaveBeenCalledWith(
        expect.objectContaining({ text: "First embedded message" }),
      ),
    );
  });

  it("sends a message through the full-page Copilot panel", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    renderPanel(transport, session.id, <QJudgeChatPanel mode="full" />);

    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    expect(
      await screen.findByRole("button", { name: /addComment|新增/i }),
    ).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "你好" } });
    fireEvent.click(screen.getByRole("button", { name: /send|送出/i }));

    await waitFor(() =>
      expect(transport.getActiveRun(session.id)).resolves.not.toBeNull(),
    );
  });

  it("closes the sidebar through the header slot", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    const onClose = vi.fn();
    renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="sidebar" onClose={onClose} />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /close|關閉/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("selects and manages existing sessions from the sidebar header", async () => {
    const transport = new MemoryCopilotTransport();
    const earlier = await transport.createSession({ title: "Earlier chat" });
    const current = await transport.createSession({ title: "Current chat" });
    const location = new MemoryCopilotSessionLocation(current.id);
    renderPanel(
      transport,
      current.id,
      <QJudgeChatPanel mode="sidebar" />,
      new MemoryCopilotModelCatalog(),
      location,
    );

    const sessionMenu = await screen.findByRole("combobox", {
      name: /history|歷史/i,
    });
    await waitFor(() => expect(sessionMenu).toHaveTextContent("Current chat"));
    fireEvent.click(sessionMenu);
    fireEvent.click(screen.getByRole("option", { name: /Earlier chat/ }));

    await waitFor(() => expect(location.get()).toBe(earlier.id));
    fireEvent.click(
      screen.getByRole("button", { name: /moreOptions|更多|選項/i }),
    );
    expect(
      await screen.findByText(/ui\.rename|rename|重新命名/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ui\.delete|delete|刪除/i),
    ).toBeInTheDocument();
  });

  it("controls model selection and pending attachments through Copilot hooks", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    const catalog = new MemoryCopilotModelCatalog([
      { id: "fast", displayName: "Fast model", isDefault: true },
      { id: "deep", displayName: "Deep model" },
    ]);
    const { container } = renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="sidebar" />,
      catalog,
    );

    const modelButton = await screen.findByRole("button", {
      name: /model|模型/i,
    });
    await waitFor(() => expect(modelButton).toHaveTextContent("Fast model"));
    fireEvent.keyDown(modelButton, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Deep model" }));
    await waitFor(() => expect(modelButton).toHaveTextContent("Deep model"));

    const file = new File(["row,value"], "grade.csv", { type: "text/csv" });
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"]',
    );
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, { target: { files: [file] } });
    expect(await screen.findByText("grade.csv")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /removeAttachment|移除附件/i }),
    );
    expect(screen.queryByText("grade.csv")).not.toBeInTheDocument();
  });

  it("locks general composer controls while an approval is pending", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="sidebar" />,
      new MemoryCopilotModelCatalog([
        { id: "fast", displayName: "Fast model", isDefault: true },
      ]),
    );

    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    fireEvent.change(input, { target: { value: "Change it" } });
    fireEvent.click(screen.getByRole("button", { name: /send|送出/i }));
    let run = null;
    await waitFor(async () => {
      run = await transport.getActiveRun(session.id);
      expect(run).not.toBeNull();
    });
    act(() => {
      transport.emit(run!.id, {
        type: "awaiting-approval",
        runId: run!.id,
        sessionId: session.id,
        sequence: 1,
        request: {
          actions: [{ name: "write" }],
          allowedDecisions: ["approve", "reject"],
        },
      });
    });

    await waitFor(() => expect(input).toBeDisabled());
    expect(
      screen.getByRole("button", { name: /addAttachment|新增附件/i }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /model|模型/i }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /send|送出/i }),
    ).toBeDisabled();
  });

  it("locks the full composer while its captured request is sending", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    const uploadResult = deferred<{
      type: "attachment";
      id: string;
      name: string;
    }>();
    vi.spyOn(transport, "uploadAttachment").mockReturnValue(uploadResult.promise);
    const { container } = renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="sidebar" />,
      new MemoryCopilotModelCatalog([
        { id: "fast", displayName: "Fast model", isDefault: true },
      ]),
    );
    const input = await screen.findByRole("textbox", { name: /message|輸入/i });
    fireEvent.change(input, { target: { value: "Grade it" } });
    const file = new File(["row,value"], "grade.csv", { type: "text/csv" });
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    fireEvent.change(fileInput!, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: /send|送出/i }));

    await waitFor(() => expect(input).toBeDisabled());
    expect(screen.getByRole("button", { name: /model|模型/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /addAttachment|新增附件/i }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /removeAttachment|移除附件/i }),
    ).toBeDisabled();

    await act(async () => {
      uploadResult.resolve({
        type: "attachment",
        id: "attachment-1",
        name: file.name,
      });
    });
    await waitFor(() => expect(input).toBeEnabled());
  });

  it("exports one stable component for every public panel slot", () => {
    const keys = Object.keys(qJudgeCopilotSlots).sort();
    const expected = [
      "approval",
      "composer",
      "emptyState",
      "errorState",
      "header",
      "history",
      "message",
      "messageList",
      "question",
      "suggestions",
    ] satisfies Array<keyof CopilotUISlots>;

    expect(keys).toEqual(expected.sort());
    expect(Object.values(qJudgeCopilotSlots).every(Boolean)).toBe(true);
  });

  it("renders both modes through the same panel", async () => {
    const transport = new MemoryCopilotTransport();
    const session = await transport.createSession();
    const { rerender } = renderPanel(
      transport,
      session.id,
      <QJudgeChatPanel mode="full" />,
    );

    expect(await screen.findByTestId("copilot-panel")).toHaveAttribute("data-copilot-mode", "full");
    expect(screen.getByRole("textbox", { name: /message|輸入/i })).toBeInTheDocument();

    rerender(
      <QJudgeCopilotBoundary
        enabled
        transport={transport}
        location={new MemoryCopilotSessionLocation(session.id)}
        storage={new MemoryCopilotStorage()}
        translations={new DefaultCopilotTranslations()}
        modelCatalog={new MemoryCopilotModelCatalog()}
        fallbackModels={[]}
      >
        <QJudgeChatPanel mode="sidebar" />
      </QJudgeCopilotBoundary>,
    );

    expect(await screen.findByTestId("copilot-panel")).toHaveAttribute("data-copilot-mode", "sidebar");
    expect(screen.getByRole("textbox", { name: /message|輸入/i })).toBeInTheDocument();
  });

});
