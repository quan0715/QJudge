import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router-dom";
import { userEvent, within } from "storybook/test";
import type { ToolInfo } from "@/core/types/chatbot.types";
import "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import AgentScreen from "../screens/AgentScreen";
import { agentRun, createFakeAgent, shownExam, storedMessage } from "./agentConversation.fixtures";
import { createExamServer, examQuestion, type ExamServerOptions } from "./examServer.fixtures";
import { ON_PHONE, phoneViewport } from "./phoneViewport";

interface PreviewProps {
  exam: ExamServerOptions;
  address: string;
  reply: string;
  /** What the agent showed while it replied. */
  shown?: ToolInfo;
  /** What the agent asks the teacher to decide. */
  requests?: ReturnType<typeof examChange>[];
}

/** One call that waits for the teacher. */
const examChange = (action: string, args: Record<string, unknown>, name = "qjudge_exam") => ({
  name,
  args: { action, contest_id: "c1", ...args },
});

function Preview({ address, reply, shown, requests }: PreviewProps) {
  const [agent] = useState(() =>
    createFakeAgent({
      activeRun: requests
        ? agentRun("awaiting_approval", {
            approvalPayload: { action_requests: requests },
            pauseSequence: 3,
          })
        : null,
      agent: { submitDecisions: async () => agentRun("running", { kind: "resume" }) },
      messages: [
        storedMessage(1, "user", "檢查期中考的題目"),
        storedMessage(2, "assistant", reply, shown && { toolExecutions: [shown] }),
      ],
    }),
  );
  return (
    <MemoryRouter initialEntries={[address]}>
      <ToastProvider>
        <AgentCopilotBoundary repository={agent.repository} transport={agent.transport} ownerKey="preview">
          <AgentScreen />
        </AgentCopilotBoundary>
      </ToastProvider>
    </MemoryRouter>
  );
}

const choice = examQuestion("q1", {
  prompt: "下列程式的時間複雜度為何？\n\n```c\nfor (int i = 0; i < n; i++)\n  for (int j = i; j < n; j++)\n    sum += a[i][j];\n```",
  options: ["$O(n)$", "$O(n \\log n)$", "$O(n^2)$", "$O(n^2 / 2)$"],
  correct_answer: 2,
  explanation: "內層共執行 $n(n+1)/2$ 次，因此是 $O(n^2)$。",
  score: 5,
});

const paper = [
  choice,
  examQuestion("q2a", {
    group_id: "g1",
    question_type: "multiple_choice",
    prompt: "哪些走訪方式會得到遞增的序列？",
    options: ["前序", "中序", "後序"],
    correct_answer: [1],
    explanation: "",
  }),
  examQuestion("q2b", {
    group_id: "g1",
    question_type: "short_answer",
    prompt: "刪除根節點後，新的根是哪個值？",
    options: [],
    correct_answer: "17",
    explanation: "以右子樹的最小值取代。",
  }),
  ...Array.from({ length: 22 }, (_, index) =>
    examQuestion(`q${index + 3}`, { prompt: `第 ${index + 3} 題的題目`, score: 3 }),
  ),
];

const meta = {
  title: "Copilot/Agent workspace",
  component: Preview,
  parameters: { layout: "fullscreen", viewport: phoneViewport },
  args: {
    exam: { questions: paper },
    address: "/agent?exam=c1&question=q1",
    reply: "看完了。第 1 題的選項 C 和 D 都正確，其他題目沒有問題。",
  },
  beforeEach({ args }) {
    const original = window.fetch;
    const server = createExamServer(args.exam);
    window.fetch = (input, init) =>
      String(input instanceof Request ? input.url : input).includes("/api/v1/")
        ? server.fetch(input, init)
        : original(input, init);
    return () => {
      window.fetch = original;
    };
  },
} satisfies Meta<typeof Preview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChoiceQuestion: Story = {};

export const QuestionGroup: Story = {
  args: {
    exam: {
      questions: paper,
      groups: [
        {
          id: "g1",
          title: "二元搜尋樹",
          shared_stem_markdown: "依序插入 `15, 8, 23, 4, 11, 17, 30` 到空的二元搜尋樹，再回答下列各題。",
        },
      ],
    },
    address: "/agent?exam=c1&question=q2b",
  },
};

export const AnsweredExam: Story = {
  args: {
    exam: {
      contest: { has_exam_attempts: true },
      questions: paper,
      answers: Array.from({ length: 32 }, (_, index) => ({ question_id: "q1", score: index % 3 ? 5 : 0 })),
    },
  },
  play: async ({ canvasElement }) => {
    const score = await within(canvasElement).findByRole("spinbutton");
    await userEvent.clear(score);
    await userEvent.type(score, "8");
  },
};

/** The agent's findings, and one of the program's own checks. */
export const Findings: Story = {
  args: {
    exam: {
      questions: paper.map((question) => (question.id === "q5" ? { ...question, correct_answer: null } : question)),
    },
    address: "/agent?exam=c1&question=q3",
    reply: "看完了，有三題要調整。",
    shown: shownExam("check", {
      findings: [
        ["q1", "options", "選項 C 和 D 都正確"],
        ["q2b", "explanation", "詳解說以右子樹的最小值取代，但沒有說明右子樹是空的時候要怎麼做"],
        ["q8", "score", "配分比同難度的題目低"],
      ],
    }),
  },
};

/** The conversation, with the rows that lead to the questions. */
export const FindingsPhone: Story = {
  ...Findings,
  globals: ON_PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("link", { name: "期中考" });
    // Only there when the window is as narrow as the story asks for.
    const back = canvas.queryByRole("button", { name: "回到對話" });
    if (back) await userEvent.click(back);
  },
};

export const FindingsOnFields: Story = {
  args: {
    reply: "第 1 題有兩個地方要調整。",
    shown: shownExam("check", {
      findings: [
        ["q1", "options", "選項 C 和 D 都正確"],
        ["q1", "score", "配分比同難度的題目低"],
      ],
    }),
  },
};

const everyBlock = examChange("update", {
  question_id: "q1",
  prompt: "下列程式的**最差**時間複雜度為何？\n\n```c\nfor (int i = 0; i < n; i++)\n  for (int j = i; j < n; j++)\n    sum += a[i][j];\n```",
  options: ["$O(n)$", "$O(n \\log n)$", "$O(n^2)$", "$O(n^3)$"],
  correct_answer: 2,
  explanation: "內層共執行 $n(n+1)/2$ 次，因此是 $O(n^2)$。選項 D 原本和 C 相同。",
  score: 6,
});

const newQuestion = {
  question_type: "single_choice",
  prompt: "以雜湊表查詢一筆資料，平均時間複雜度為何？",
  options: ["$O(1)$", "$O(\\log n)$", "$O(n)$"],
  correct_answer: 0,
  explanation: "雜湊函數分布平均時，每個位置只有少數資料。",
  score: 4,
};

/** Every part of one question is changed. */
export const ChangedQuestion: Story = {
  args: { reply: "選項 C 和 D 都正確，我把這一題改好了。", requests: [everyBlock] },
};

export const ChangedQuestionPhone: Story = { ...ChangedQuestion, globals: ON_PHONE };

/** The change has just arrived: the assistant opens the exam, and the teacher stays in the conversation. */
export const ReviewRowPhone: Story = {
  args: { ...ChangedQuestion.args, address: "/agent" },
  globals: ON_PHONE,
};

/** One option is changed and one is new; the answer stays what it was. */
export const AddedOption: Story = {
  args: {
    reply: "選項 C 和 D 都正確，我改了 D，也加了一個選項。",
    requests: [
      examChange("update", {
        question_id: "q1",
        options: ["$O(n)$", "$O(n \\log n)$", "$O(n^2)$", "$O(n^3)$", "$O(2^n)$"],
        correct_answer: 2,
      }),
    ],
  },
};

/** Several changes; the first is decided, the next one is on screen, and nothing has been sent. */
export const SeveralChanges: Story = {
  args: {
    reply: "有三題要調整。",
    requests: [
      everyBlock,
      examChange("update", { question_id: "q2b", explanation: "以右子樹的最小值取代；右子樹是空的時候，由左子樹接上。" }),
      examChange("update", { question_id: "q8", score: 5 }),
    ],
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "套用" }));
  },
};

/** Back on a decided change, which can still be decided the other way. */
export const DecidedChange: Story = {
  args: SeveralChanges.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "套用" }));
    await userEvent.click(await canvas.findByRole("button", { name: "第 1 題，已決定" }));
  },
};

export const NewQuestion: Story = {
  args: { reply: "加了一題雜湊表。", requests: [examChange("create", newQuestion)] },
};

export const DeletedQuestion: Story = {
  args: { reply: "第 1 題和第 4 題重複，建議刪除。", requests: [examChange("delete", { question_id: "q1" })] },
};

/** Students have answered, so the teacher says what happens to their grades. */
export const ChangeWithGrades: Story = {
  args: {
    exam: {
      contest: { has_exam_attempts: true },
      questions: paper,
      answers: Array.from({ length: 32 }, (_, index) => ({ question_id: "q1", score: index % 3 ? 5 : 0 })),
    },
    reply: "第 1 題比較難，建議提高配分。",
    requests: [
      examChange("update", { question_id: "q1", score: 8 }),
      examChange("update", { question_id: "q8", explanation: "先看中間的值，再決定往哪一邊找。" }),
    ],
  },
};

export const ChangeWithError: Story = {
  args: { reply: "調整了第 1 題的配分。", requests: [examChange("update", { question_id: "q1", score: 6 })] },
  play: async ({ canvasElement }) => {
    await userEvent.clear(await within(canvasElement).findByRole("spinbutton"));
  },
};

/** Requests that the workspace cannot show. */
export const OtherRequest: Story = {
  args: {
    reply: "要從題庫加入三題。",
    requests: [examChange("import_from_bank", { bank_id: "bank-1", question_ids: ["b1", "b2", "b3"] })],
  },
};

export const Unavailable: Story = { args: { address: "/agent?exam=missing" } };

export const NoQuestions: Story = { args: { exam: { questions: [] }, address: "/agent?exam=c1" } };
