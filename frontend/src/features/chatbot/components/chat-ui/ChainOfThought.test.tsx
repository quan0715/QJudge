import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CopilotToolPart } from "@copilot";

import { ChainOfThought } from "./ChainOfThought";
import { QJudgeChatPresentationContext } from "./qJudgeChatPresentationContext";

const task = (overrides: Partial<CopilotToolPart> = {}): CopilotToolPart => ({
  type: "tool",
  toolCallId: "T1",
  toolName: "task",
  state: "output-ready",
  input: { description: "批改 Q3 TCP 三向交握\n細節：逐份閱讀作答" },
  ...overrides,
});

const child: CopilotToolPart = {
  type: "tool",
  toolCallId: "C1",
  toolName: "echo_tool",
  state: "output-ready",
  parentToolCallId: "T1",
};

describe("ChainOfThought subagents", () => {
  it("renders task as a subagent card titled by description", () => {
    render(<ChainOfThought steps={[task()]} isProcessing={false} />);

    expect(screen.getByText("批改 Q3 TCP 三向交握")).toBeInTheDocument();
    expect(screen.queryByText(/細節/)).not.toBeInTheDocument();
  });

  it("marks a subagent with its own icon instead of a text tag", () => {
    render(<ChainOfThought steps={[task()]} isProcessing={false} />);

    expect(screen.getByRole("img", { name: "ui.subagent" })).toBeInTheDocument();
    expect(screen.queryByText("ui.subagent")).not.toBeInTheDocument();
  });

  it("truncates long descriptions", () => {
    const description = "批".repeat(50);
    render(<ChainOfThought steps={[task({ input: { description } })]} isProcessing={false} />);

    expect(screen.getByText(`${"批".repeat(40)}…`)).toBeInTheDocument();
  });

  it("nests child tool steps inside the subagent card", () => {
    render(<ChainOfThought steps={[task(), child]} isProcessing={false} />);

    const card = screen.getByText("批改 Q3 TCP 三向交握").closest("li");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("echo_tool #1")).toBeInTheDocument();
    const topLevelItems = screen
      .getAllByRole("listitem")
      .filter((item) => item.parentElement?.closest("li") === null);
    expect(topLevelItems).toHaveLength(1);
  });

  it("renders legacy tools without parent as flat steps", () => {
    const legacy: CopilotToolPart = {
      type: "tool",
      toolCallId: "L1",
      toolName: "lookup",
      state: "output-ready",
    };
    render(<ChainOfThought steps={[legacy]} isProcessing={false} />);

    expect(screen.getByText("lookup #1")).toBeVisible();
  });

  it("shows subagent result after completion", () => {
    render(
      <ChainOfThought steps={[task({ output: "Q3 完成 36 份" })]} isProcessing={false} />,
    );

    fireEvent.click(screen.getByText("批改 Q3 TCP 三向交握"));
    expect(screen.getByText("ui.subagentResult")).toBeVisible();
    expect(screen.getByText("Q3 完成 36 份")).toBeVisible();
  });

  it("renders clean subagent output as Markdown", () => {
    render(<ChainOfThought steps={[task({ output: "## 批改完成\n\n**已提交**\n\n- 16 份作答" })]} isProcessing={false} />);
    fireEvent.click(screen.getByText("批改 Q3 TCP 三向交握"));
    expect(screen.getByRole("heading", { name: "批改完成" })).toBeVisible();
    expect(screen.getByText("已提交").tagName).toBe("STRONG");
    expect(screen.getByText("16 份作答").tagName).toBe("LI");
  });

  it("extracts old Command ToolMessage content safely and renders Markdown", () => {
    const output = String.raw`Command(update={'files': {}, 'messages': [ToolMessage(content='\n## 完成\n\n**Teacher\'s notes**\n\n<script>throw Error("bad")</script>', name='task', tool_call_id='T1')]})`;
    const { container } = render(<ChainOfThought steps={[task({ output })]} isProcessing={false} />);
    fireEvent.click(screen.getByText("批改 Q3 TCP 三向交握"));
    expect(screen.getByRole("heading", { name: "完成" })).toBeVisible();
    expect(screen.getByText("Teacher's notes").tagName).toBe("STRONG");
    expect(screen.queryByText(/Command\(update/)).not.toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });

  it("opens the running subagent with its activity and todos", () => {
    render(
      <ChainOfThought
        steps={[child]}
        isProcessing
        activeStep={task({
          state: "input-ready",
          activity: {
            text: "正在讀取作答",
            todos: [{ id: "1", label: "建立 rubric", status: "in_progress" }],
          },
        })}
      />,
    );

    expect(screen.getByText("正在讀取作答")).toBeVisible();
    expect(screen.getByText("建立 rubric")).toBeVisible();
    expect(screen.getByText(/echo_tool/)).toBeVisible();
  });
});

describe("ChainOfThought in the docked panel", () => {
  const tool = (n: number): CopilotToolPart => ({
    type: "tool",
    toolCallId: `S${n}`,
    toolName: `tool_${n}`,
    state: "output-ready",
  });
  const docked = (ui: React.ReactNode) =>
    render(
      <QJudgeChatPresentationContext.Provider value={{ mode: "sidebar", docked: true }}>
        {ui}
      </QJudgeChatPresentationContext.Provider>,
    );

  it("lists steps as plain rows that open to show their details", () => {
    docked(<ChainOfThought steps={[{ ...tool(1), input: { q: 1 } }]} isProcessing={false} />);

    const row = screen.getByText("tool_1").closest("details");
    expect(row).not.toBeNull();
    fireEvent.click(within(row as HTMLElement).getByText("tool_1"));
    expect(row).toHaveAttribute("open");
    expect(within(row as HTMLElement).getByText(/"q": 1/)).toBeInTheDocument();
  });

  it("folds steps after the third behind one row", () => {
    docked(<ChainOfThought steps={[1, 2, 3, 4, 5].map(tool)} isProcessing={false} />);

    expect(screen.getByText("tool_3")).toBeInTheDocument();
    expect(screen.queryByText("tool_4")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "＋ 2 個步驟" }));
    expect(screen.getByText("tool_5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /個步驟/ })).toBeNull();
  });
});
