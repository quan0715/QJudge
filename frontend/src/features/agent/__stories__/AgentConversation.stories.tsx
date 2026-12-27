import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router-dom";
import type { ChatMessage } from "@/core/types/chatbot.types";
import "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import { useAgentSession } from "../contexts/agentSession";
import AgentScreen from "../screens/AgentScreen";
import { agentRun, createFakeAgent, storedMessage, type FakeAgentOptions } from "./agentConversation.fixtures";
import { ON_PHONE, phoneViewport } from "./phoneViewport";

interface PreviewProps {
  scenario(): FakeAgentOptions;
  /** A message that waits until the run is over. */
  queued?: string;
}

function Queued({ text }: { text: string }) {
  const { queue } = useAgentSession();
  useEffect(() => {
    queue.add(text);
  }, [queue, text]);
  return null;
}

function Preview({ scenario, queued }: PreviewProps) {
  const [agent] = useState(() => createFakeAgent(scenario()));
  return (
    <MemoryRouter>
      <ToastProvider>
        <AgentCopilotBoundary repository={agent.repository} transport={agent.transport} ownerKey="preview">
          {queued && <Queued text={queued} />}
          <AgentScreen />
        </AgentCopilotBoundary>
      </ToastProvider>
    </MemoryRouter>
  );
}

const EXCHANGES = [
  ["第 1 題的配分合理嗎？", "合理。這題 5 分，和其他單選題一致。"],
  ["有沒有題目重複？", "第 4 題和第 9 題都在考**二元搜尋的條件**，問法不同，但答案相同。"],
  [
    "列出各題型的配分",
    "| 題型 | 題數 | 配分 |\n| --- | --- | --- |\n| 單選 | 10 | 50 |\n| 填空 | 5 | 25 |\n| 申論 | 1 | 25 |",
  ],
  ["第 7 題的程式碼有錯嗎？", "迴圈少走一次：\n\n```python\nfor i in range(1, n):\n    total += i\n```\n\n要算到 `n`，上限應該是 `n + 1`。"],
];

const conversation: ChatMessage[] = [
  ...Array.from({ length: 56 }, (_, index) => {
    const [question, answer] = EXCHANGES[Math.floor(index / 2) % EXCHANGES.length];
    return index % 2 === 0
      ? storedMessage(index + 1, "user", question)
      : storedMessage(index + 1, "assistant", answer);
  }),
  storedMessage(57, "user", "把第 2 題改難一點"),
  storedMessage(58, "assistant", "我把遞迴深度從 3 層加到 4 層。改成要學生寫出每一層的回傳值。", {
    approvalHistory: [
      { contentOffset: 18, decisions: [{ type: "reject", message: "不要加深，改成要寫出過程" }] },
      { contentOffset: 33, decisions: [{ type: "approve" }] },
    ],
  }),
  storedMessage(59, "user", "謝謝，再看一次整份考試"),
  storedMessage(60, "assistant", "看完了，還有兩個地方要注意：\n\n1. 第 6 題的選項 C 和 D 都正確。\n2. 總分是 105 分，比設定多 5 分。"),
];

const request = storedMessage(1, "user", "檢查期中考的題目");

const scenarios = {
  empty: (): FakeAgentOptions => ({}),
  long: (): FakeAgentOptions => ({
    messages: conversation.slice(-50),
    agent: {
      getMessagesBefore: async (before) =>
        conversation.filter((_, index) => index + 1 < before).slice(-50),
    },
  }),
  running: (): FakeAgentOptions => ({
    messages: [
      request,
      storedMessage(2, "assistant", "我先讀完整份考試，再逐題檢查。", {
        todoItems: [
          { id: "1", label: "讀取期中考的所有題目", status: "success" },
          { id: "2", label: "檢查題目敘述與答案", status: "in_progress" },
          { id: "3", label: "核對配分與總分", status: "pending" },
        ],
      }),
    ],
    activeRun: agentRun("running"),
  }),
  question: (): FakeAgentOptions => ({
    messages: [
      request,
      storedMessage(2, "assistant", "", {
        toolExecutions: [{ toolCallId: "a", toolName: "qjudge_browse" }],
      }),
    ],
    activeRun: agentRun("awaiting_user_answer", {
      questionPayload: {
        question: "有兩份期中考，要檢查哪一份？",
        input_type: "choice",
        options: ["資料結構期中考", "演算法期中考（補考）"],
      },
    }),
  }),
  failed: (): FakeAgentOptions => ({
    messages: [
      request,
      storedMessage(2, "assistant", "我先讀完整份考試。", {
        toolExecutions: [
          { toolCallId: "a", toolName: "qjudge_browse" },
          { toolCallId: "b", toolName: "qjudge_exam", isError: true },
        ],
      }),
    ],
    activeRun: agentRun("running"),
    failsAfterMs: 200,
  }),
};

const meta = {
  title: "Copilot/Agent conversation",
  component: Preview,
  parameters: { layout: "fullscreen", viewport: phoneViewport },
} satisfies Meta<typeof Preview>;

export default meta;
type Story = StoryObj<typeof meta>;

const QUEUED = "檢查完之後，把每題的配分加起來，看看總分是不是 100 分。";

export const Empty: Story = { args: { scenario: scenarios.empty } };
export const LongConversation: Story = { args: { scenario: scenarios.long } };
export const Running: Story = { args: { scenario: scenarios.running } };
export const Waiting: Story = { args: { scenario: scenarios.running, queued: QUEUED } };
export const Question: Story = { args: { scenario: scenarios.question } };
export const Failed: Story = { args: { scenario: scenarios.failed } };

export const EmptyPhone: Story = { ...Empty, globals: ON_PHONE };
export const LongConversationPhone: Story = { ...LongConversation, globals: ON_PHONE };
export const RunningPhone: Story = { ...Running, globals: ON_PHONE };
export const WaitingPhone: Story = { ...Waiting, globals: ON_PHONE };
export const QuestionPhone: Story = { ...Question, globals: ON_PHONE };
export const FailedPhone: Story = { ...Failed, globals: ON_PHONE };
