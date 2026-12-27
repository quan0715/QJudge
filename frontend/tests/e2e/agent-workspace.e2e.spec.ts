/**
 * The agent page against the real stack; only the model is scripted
 * (ci/compose.agent.yml). The scripts and the messages that start them are in
 * ai-service/tests/fakes/scripted_model.py.
 */
import {
  expect,
  test as base,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { TEST_USERS } from "../helpers/data.helper";

type SignIn = Awaited<ReturnType<BrowserContext["storageState"]>>;

interface Exam {
  id: string;
  name: string;
  /** The questions as the server has them now. */
  questions(): Promise<{ score: number; prompt: string }[]>;
}

const QUESTIONS = [
  {
    question_type: "single_choice",
    prompt: "哪一個資料結構是先進先出？",
    options: ["佇列", "堆疊", "樹", "圖"],
    correct_answer: 0,
    score: 5,
  },
  {
    question_type: "short_answer",
    prompt: "二元搜尋的時間複雜度是什麼？",
    correct_answer: "O(log n)",
    score: 50,
  },
  {
    question_type: "single_choice",
    prompt: "哪一個資料結構是後進先出？",
    options: ["堆疊", "佇列", "堆疊", "樹"],
    correct_answer: 0,
    score: 5,
  },
];
const [, SECOND] = QUESTIONS;

/** A reply goes through the queue, the worker and the tools. */
const REPLY = { timeout: 45_000 };

async function json(response: APIResponse) {
  expect(response.ok(), `${response.url()}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}

/** A teacher has one conversation, which outlives the page and can still hold a run. */
async function restartConversation(api: APIRequestContext) {
  await expect(async () => {
    const { active_run: run } = await json(await api.post("/api/v1/ai/agent-session/"));
    // It can end by itself just now; the restart tells whether one is left.
    if (run) await api.post(`/api/v1/ai/runs/${run.run_id}/cancel/`);
    await json(await api.post("/api/v1/ai/agent-session/restart/"));
  }).toPass({ timeout: 30_000 });
}

const test = base.extend<{ api: APIRequestContext; conversation: void; exam: Exam }, { signIn: SignIn }>({
  signIn: [
    async ({ playwright }, provide, { project }) => {
      const request = await playwright.request.newContext({ baseURL: project.use.baseURL });
      await json(
        await request.post("/api/v1/auth/login/password", {
          data: { identifier: TEST_USERS.teacher.email, password: TEST_USERS.teacher.password },
        }),
      );
      const state = await request.storageState();
      await request.dispose();
      await provide(state);
    },
    { scope: "worker" },
  ],
  storageState: ({ signIn }, provide) => provide(signIn),
  api: async ({ playwright, baseURL, signIn }, provide) => {
    const csrf = signIn.cookies.find(({ name }) => name === "csrftoken")?.value;
    expect(csrf).toBeTruthy();
    const api = await playwright.request.newContext({
      baseURL,
      storageState: signIn,
      extraHTTPHeaders: { "X-CSRFToken": csrf! },
    });
    await provide(api);
    await api.dispose();
  },
  conversation: [
    async ({ api }, provide) => {
      await restartConversation(api);
      await provide();
      await restartConversation(api);
    },
    { auto: true },
  ],
  exam: async ({ api }, provide, testInfo) => {
    // The agent finds the exam by this name.
    const name = `小米 E2E ${testInfo.parallelIndex}-${testInfo.retry}-${Date.now()}`;
    const created: string[] = [];
    try {
      const classroom = await json(await api.post("/api/v1/classrooms/", { data: { name } }));
      created.unshift(`/api/v1/classrooms/${classroom.data.uuid}/`);
      const bound = await json(
        await api.post(`/api/v1/classrooms/${classroom.data.uuid}/contests/`, {
          data: { name, contest_type: "paper_exam", cheat_detection_enabled: false },
        }),
      );
      const contest = `/api/v1/contests/${bound.data.contest_id}/`;
      created.unshift(contest);
      for (const data of QUESTIONS) await json(await api.post(`${contest}exam-questions/`, { data }));
      await provide({
        id: bound.data.contest_id,
        name,
        questions: async () => json(await api.get(`${contest}exam-questions/`)),
      });
    } finally {
      for (const path of created) {
        const response = await api.delete(path);
        expect.soft(response.ok(), `cleanup ${path}: ${await response.text()}`).toBeTruthy();
      }
    }
  },
});

// One after the other, as they all use the teacher's only conversation.
test.describe.configure({ mode: "default", timeout: 120_000 });

const input = (page: Page) => page.getByRole("textbox", { name: "訊息", exact: true });
const strip = (page: Page) => page.getByRole("navigation", { name: "題目", exact: true });
const question = (page: Page, number: number) =>
  page.getByRole("region", { name: `第 ${number} 題`, exact: true });
const score = (page: Page, number: number) => question(page, number).getByRole("spinbutton");
const prompt = (page: Page, number: number) =>
  question(page, number).getByRole("region", { name: "題目", exact: true });
const said = (page: Page, speaker: "你" | "小米", text: string) =>
  page.getByRole("article", { name: speaker, exact: true }).filter({ hasText: text });

async function openAgent(page: Page, exam?: Exam) {
  await page.goto(exam ? `/agent?exam=${exam.id}` : "/agent");
  await expect(input(page)).toBeVisible();
  if (exam) await expect(strip(page)).toBeVisible(REPLY);
}

const TASKS = "/api/v1/ai/agent-session/tasks/";
interface Task {
  title: string;
  status: string;
  session_id: string;
  run_id: string;
  kind: string;
  page_context: { segments: { type: string; ids: { contest_id?: string } }[] } | null;
}

async function tasks(api: APIRequestContext): Promise<Task[]> {
  return (await json(await api.get(TASKS))).tasks;
}

async function visitTask(page: Page, instruction: string) {
  await page.getByRole("button", { name: "選單", exact: true }).click();
  await page.getByRole("menuitem", { name: "小米的任務", exact: true }).click();
  const item = page.getByRole("dialog").getByRole("button", { name: instruction, exact: true });
  await expect(item).toBeVisible(REPLY);
  await item.click();
  await expect(page).toHaveURL(/[?&]task=/);
  await expect(said(page, "你", instruction)).toBeVisible(REPLY);
}

async function askAndVisitTask(page: Page, exam: Exam, instruction: string) {
  await openAgent(page, exam);
  await say(page, instruction);
  await expect(said(page, "小米", "我會在背景")).toBeVisible(REPLY);
  await visitTask(page, instruction);
}

async function say(page: Page, text: string) {
  await input(page).fill(text);
  await page.getByRole("button", { name: "送出", exact: true }).click();
  await expect(input(page)).toHaveValue("");
}

/**
 * Presses until the page takes it: right after it moved on to a question, a
 * press could still be meant for the one before and is ignored.
 */
async function decide(page: Page, number: number, decision: "套用" | "不採用") {
  const button = question(page, number).getByRole("button", { name: decision, exact: true, disabled: false });
  await expect(button).toBeVisible();
  await expect(async () => {
    if (await button.isVisible()) await button.click({ timeout: 1_000 });
    await expect(button).toBeHidden({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

for (const operation of ["出題", "改題"] as const) {
  test(`背景${operation} leaves the main conversation free while the teacher reviews`, async ({ page, exam, api }) => {
    const create = operation === "出題";
    const request = `背景${operation}「${exam.name}」`;
    const instruction = create ? `出一題「${exam.name}」` : `修改「${exam.name}」第 2 題`;
    async function task(): Promise<Task | undefined> {
      return (await tasks(api)).find((item) => item.title === instruction);
    }

    await openAgent(page, exam);
    try {
      await say(page, request);
      const started = `我會在背景${operation}。`;
      await expect(said(page, "小米", started)).toBeVisible(REPLY);
      await expect.poll(task, REPLY).toMatchObject({
        kind: create ? "generate" : "revise", status: "awaiting_approval",
      });

      // The main session accepts another turn while this child is paused.
      await say(page, "謝謝");
      await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
      const waiting = await task();
      expect(waiting?.status).toBe("awaiting_approval");
      expect(await exam.questions()).toMatchObject(QUESTIONS);

      expect(waiting?.page_context?.segments).toContainEqual(
        expect.objectContaining({ type: "contest", ids: { contest_id: exam.id } }),
      );
      await visitTask(page, instruction);
      await expect(page).toHaveURL((url) =>
        url.searchParams.get("task") === waiting?.session_id && url.searchParams.get("exam") === exam.id,
      );
      await expect(said(page, "小米", "收到。")).toHaveCount(0);
      if (create) {
        const draft = page.getByRole("region", { name: "新題目", exact: true });
        await expect(draft).toContainText("推入堆疊的最後一個元素會在何時取出？", REPLY);
        await draft.getByRole("button", { name: "套用", exact: true }).click();
      } else {
        await expect(score(page, 2)).toHaveValue("10", REPLY);
        await expect(prompt(page, 2)).toContainText("（請說明理由）");
        await decide(page, 2, "套用");
      }
      const result = create ? "已新增 1 題。" : "已修改 1 題。";
      await expect(said(page, "小米", result)).toBeVisible(REPLY);
      await expect.poll(async () => (await task())?.status, REPLY).toBe("completed");
      expect(await exam.questions()).toMatchObject(create
        ? [...QUESTIONS, { prompt: "推入堆疊的最後一個元素會在何時取出？", score: 5 }]
        : [QUESTIONS[0], { ...SECOND, score: 10, prompt: SECOND.prompt + "（請說明理由）" }, QUESTIONS[2]],
      );

      const before = await tasks(api);
      await say(page, "這是同一份工作的追問");
      await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
      expect((await tasks(api)).map((row) => row.session_id).sort()).toEqual(
        before.map((row) => row.session_id).sort(),
      );
      expect((await task())?.session_id).toBe(waiting?.session_id);
      await page.getByRole("button", { name: "回到小米", exact: true }).click();
      await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
      await expect(said(page, "小米", result)).toHaveCount(0);
      await expect(said(page, "你", "這是同一份工作的追問")).toHaveCount(0);
    } finally {
      const remaining = await task();
      if (remaining && !["failed", "cancelled", "completed"].includes(remaining.status)) {
        await api.post(`/api/v1/ai/runs/${remaining.run_id}/cancel/`);
      }
    }
  });
}

test("two tasks can wait for separate reviews while chat stays available", async ({ page, exam, api }) => {
  const create = `出一題「${exam.name}」`;
  const revise = `修改「${exam.name}」第 2 題`;
  const direct = await api.post(TASKS, { data: { kind: "generate", instruction: create, request_id: "manual" } });
  expect(direct.status()).toBe(405);
  await openAgent(page, exam);
  const titles = [create, revise];
  const jobs = async () => (await tasks(api)).filter((row) => titles.includes(row.title));
  try {
    await say(page, create);
    await expect(said(page, "小米", "我會在背景出題。")).toBeVisible(REPLY);
    await say(page, revise);
    await expect(said(page, "小米", "我會在背景改題。")).toBeVisible(REPLY);
    await expect.poll(async () => (await jobs()).map((row) => row.status), REPLY).toEqual([
      "awaiting_approval", "awaiting_approval",
    ]);
    const pending = await jobs();
    expect(new Set(pending.map((row) => row.session_id)).size).toBe(2);
    expect(await exam.questions()).toMatchObject(QUESTIONS);
    // Send with both review notifications on screen, not just present on the server.
    await expect(page.getByRole("button", { name: /2 件等你確認/ })).toBeVisible(REPLY);
    await say(page, "謝謝");
    await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);

    await visitTask(page, revise);
    await expect(score(page, 2)).toHaveValue("10", REPLY);
    await decide(page, 2, "不採用");
    await expect(said(page, "小米", "好，先不修改。")).toBeVisible(REPLY);
    expect((await jobs()).find((row) => row.kind === "generate")?.status).toBe("awaiting_approval");
    await page.getByRole("button", { name: "回到小米", exact: true }).click();
    await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
    await visitTask(page, create);
    const draft = page.getByRole("region", { name: "新題目", exact: true });
    await expect(draft).toBeVisible(REPLY);
    await draft.getByRole("button", { name: "套用", exact: true }).click();
    await expect(said(page, "小米", "已新增 1 題。")).toBeVisible(REPLY);
    expect(await exam.questions()).toMatchObject([
      ...QUESTIONS, { prompt: "推入堆疊的最後一個元素會在何時取出？", score: 5 },
    ]);
  } finally {
    for (const job of await jobs()) {
      if (!["failed", "cancelled", "completed"].includes(job.status)) {
        await api.post(`/api/v1/ai/runs/${job.run_id}/cancel/`);
      }
    }
  }
});

test("a check marks the questions with a problem and leads to the field", async ({ page, exam }) => {
  await askAndVisitTask(page, exam, `檢查「${exam.name}」`);

  await expect(said(page, "小米", "2 題需要處理。")).toBeVisible(REPLY);
  await expect(page).toHaveURL(/[?&]exam=/);
  for (const name of ["第 1 題", "第 2 題，需要處理", "第 3 題，需要處理"]) {
    await expect(strip(page).getByRole("button", { name, exact: true })).toBeVisible();
  }

  const findings = page.getByRole("list", { name: "需要處理", exact: true }).getByRole("button");
  await expect(findings).toHaveCount(2);
  await findings.filter({ hasText: "第 3 題" }).click();
  await expect(question(page, 3).getByRole("button", { name: "編輯文字：選項 A", exact: true })).toBeFocused();
  await findings.filter({ hasText: "第 2 題" }).click();
  await expect(score(page, 2)).toBeFocused();
});

test("an adjusted and a skipped field are written as the teacher left them", async ({ page, exam }) => {
  await askAndVisitTask(page, exam, `修改「${exam.name}」第 2 題`);

  await expect(score(page, 2)).toHaveValue("10", REPLY);
  await expect(prompt(page, 2)).toContainText("（請說明理由）");
  await score(page, 2).fill("12");
  await question(page, 2).getByRole("button", { name: "略過題目", exact: true }).click();
  await expect(question(page, 2).getByText("1 項修改", { exact: true })).toBeVisible();
  await decide(page, 2, "套用");

  await expect(said(page, "小米", "已修改 1 題。")).toBeVisible(REPLY);
  await expect(page.getByText("已套用：第 2 題", { exact: true })).toBeVisible();
  // What the server has, not what the form still shows.
  await page.reload();
  await expect(score(page, 2)).toHaveValue("12");
  await expect(prompt(page, 2)).toContainText(SECOND.prompt);
  await expect(prompt(page, 2)).not.toContainText("（請說明理由）");
  expect(await exam.questions()).toMatchObject([
    QUESTIONS[0],
    { ...SECOND, score: 12 },
    QUESTIONS[2],
  ]);
});

test("of three changes in one round, two are applied and one is not", async ({ page, exam }) => {
  await askAndVisitTask(page, exam, `修改「${exam.name}」第 1 到 3 題`);

  const changes = page.getByRole("list", { name: "修改", exact: true }).getByRole("button");
  await expect(changes).toHaveCount(3, REPLY);
  await decide(page, 1, "套用");
  await decide(page, 2, "不採用");
  await decide(page, 3, "套用");

  await expect(said(page, "小米", "已修改 2 題。")).toBeVisible(REPLY);
  await expect(page.getByText("已套用：第 1 題、第 3 題", { exact: true })).toBeVisible();
  await expect(page.getByText("未採用：1 項", { exact: true })).toBeVisible();
  expect(await exam.questions()).toMatchObject([
    { ...QUESTIONS[0], score: 10 },
    SECOND,
    { ...QUESTIONS[2], score: 30 },
  ]);
});

test("the conversation, a comment and the waiting change survive a reload and another device", async ({
  page,
  exam,
  browser,
  baseURL,
  signIn,
}) => {
  const request = `修改「${exam.name}」第 2 題`;
  const comment = "配分再低一點";
  const expectWaitingChange = async (device: Page) => {
    await expect(strip(device).getByRole("button", { name: "第 2 題，有修改", exact: true })).toBeVisible(REPLY);
    await expect(score(device, 2)).toHaveValue("5");
    await expect(prompt(device, 2)).toContainText("（請舉一個例子）");
    await expect(said(device, "你", request)).toBeVisible();
    await expect(said(device, "你", comment)).toBeVisible();
    await expect(said(device, "小米", "依你的意見改成這樣。")).toBeVisible();
  };

  await askAndVisitTask(page, exam, request);
  await expect(score(page, 2)).toHaveValue("10", REPLY);
  await say(page, comment);
  await expect(score(page, 2)).toHaveValue("5", REPLY);
  await expectWaitingChange(page);
  await page.reload();
  await expectWaitingChange(page);
  expect(await exam.questions()).toMatchObject(QUESTIONS);

  const other = await browser.newPage({ baseURL, storageState: signIn });
  try {
    await other.goto(page.url());
    await expectWaitingChange(other);
    await decide(other, 2, "套用");
    await expect(said(other, "小米", "已修改 1 題。")).toBeVisible(REPLY);
  } finally {
    await other.close();
  }
  expect((await exam.questions())[1]).toMatchObject({
    score: 5,
    prompt: `${SECOND.prompt}（請舉一個例子）`,
  });
});

test("the chat panel and the agent page do not see each other's conversation", async ({ page, api }) => {
  const title = `舊對話 ${Date.now()}`;
  const { session_id: chatId } = await json(await api.post("/api/v1/ai/sessions/", { data: {} }));
  const chat = `/api/v1/ai/sessions/${chatId}/`;
  try {
    await json(await api.post(`${chat}rename/`, { data: { title } }));
    const before = await json(await api.get(chat));
    const panelTitle = page
      .getByRole("toolbar", { name: "小米", exact: true })
      .getByRole("button", { name: title, exact: true });
    const expectOwnAddress = async () => {
      await expect(input(page)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/agent" && !url.searchParams.has("ai_session_id"));
      expect(await page.evaluate(() => localStorage.getItem("copilot:last-session-id"))).toBe(chatId);
    };

    await openAgent(page);
    await page.getByRole("button", { name: "選單", exact: true }).click();
    await page.getByRole("menuitem", { name: "回到教室", exact: true }).click();
    await page.getByRole("button", { name: "小米", exact: true }).click();
    await expect(panelTitle).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get("ai_session_id") === chatId);

    // Within the same page load, with the panel open until now.
    await page.goBack();
    await expectOwnAddress();
    await say(page, "你好");
    await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
    await expectOwnAddress();

    const { session_id: agentId } = await json(await api.post("/api/v1/ai/agent-session/"));
    const listed = await json(await api.get("/api/v1/ai/sessions/"));
    const ids = listed.results.map(({ session_id: id }: { session_id: string }) => id);
    expect(ids).toContain(chatId);
    expect(ids).not.toContain(agentId);
    expect(await json(await api.get(chat))).toEqual(before);

    await page.goForward();
    await expect(panelTitle).toBeVisible();
    // By its address, with the panel still open according to the browser.
    let chatRequests: string[] = [];
    page.on("request", (request) => {
      // The page before this one could still ask for its own conversation.
      if (request.isNavigationRequest()) chatRequests = [];
      else if (new URL(request.url()).pathname.startsWith("/api/v1/ai/sessions/")) chatRequests.push(request.url());
    });
    await openAgent(page);
    await expect(said(page, "小米", "收到。")).toBeVisible();
    await expectOwnAddress();
    expect(chatRequests).toEqual([]);
  } finally {
    const response = await api.delete(chat);
    expect.soft(response.ok(), `cleanup ${chat}: ${await response.text()}`).toBeTruthy();
  }
});

test("a message sent while the agent is answering waits and goes out by itself", async ({ page, api }) => {
  await openAgent(page);
  await say(page, "慢慢回答");
  await expect(said(page, "小米", "我先把整份考卷讀一遍。")).toBeVisible(REPLY);
  await say(page, "謝謝");
  await expect(page.getByText("等待中", { exact: true })).toBeVisible();

  await expect(said(page, "小米", "說完了。")).toBeVisible(REPLY);
  await expect(said(page, "小米", "收到。")).toBeVisible(REPLY);
  await expect(page.getByText("等待中", { exact: true })).toBeHidden();
  const { messages } = await json(await api.post("/api/v1/ai/agent-session/"));
  expect(messages.map(({ role, content }: { role: string; content: string }) => [role, content])).toEqual([
    ["user", "慢慢回答"],
    ["assistant", expect.stringMatching(/^我先把整份考卷讀一遍。.*說完了。$/)],
    ["user", "謝謝"],
    ["assistant", "收到。"],
  ]);
});
