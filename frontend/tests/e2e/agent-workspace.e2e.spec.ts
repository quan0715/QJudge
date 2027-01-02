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
import labels from "../../src/i18n/locales/zh-TW/agent.json" with { type: "json" };
import { TEST_USERS } from "../helpers/data.helper";

type SignIn = Awaited<ReturnType<BrowserContext["storageState"]>>;

interface Exam {
  id: string;
  classroomId: string;
  name: string;
  tasks(): Promise<Task[]>;
  proposal(task: Task): Promise<{ prompt: string; score: number }>;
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
    let exam: Exam | undefined;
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
      // Each test owns a fresh paper. Titles are presentation, never identifiers.
      const id = bound.data.contest_id;
      exam = {
        id,
        classroomId: classroom.data.uuid,
        name,
        tasks: async () => (await tasks(api)).filter((task) => task.page_context?.segments.some(
          (segment) => segment.type === "contest" && segment.ids.contest_id === id,
        )),
        proposal: async (task) => {
          const { active_run: run } = await json(await api.get(TASKS + task.session_id + "/"));
          expect(run).toMatchObject({ run_id: task.run_id, status: "awaiting_approval" });
          const requests = run.pause_payload.action_requests;
          expect(requests).toHaveLength(1);
          const [{ name: tool, args }] = requests;
          expect(tool).toBe("qjudge_exam");
          expect(args).toMatchObject({
            contest_id: id, action: task.kind === "generate" ? "create" : "update",
            prompt: expect.stringMatching(/\S/), score: expect.any(Number),
          });
          expect(args.score).toBeGreaterThan(0);
          return { prompt: args.prompt, score: args.score };
        },
        questions: async () => json(await api.get(`${contest}exam-questions/`)),
      };
      await provide(exam);
    } finally {
      if (exam) {
        for (const task of await exam.tasks()) {
          if (!["failed", "cancelled", "completed"].includes(task.status)) {
            await api.post(`/api/v1/ai/runs/${task.run_id}/cancel/`);
          }
        }
      }
      for (const path of created) {
        const response = await api.delete(path);
        expect.soft(response.ok(), `cleanup ${path}: ${await response.text()}`).toBeTruthy();
      }
    }
  },
});

// One after the other, as they all use the teacher's only conversation.
test.describe.configure({ mode: "default", timeout: 120_000 });

const input = (page: Page) => page.getByRole("textbox", { name: labels.input, exact: true });
const strip = (page: Page) => page.getByRole("navigation", { name: labels.workspace.questions, exact: true });
const question = (page: Page, number: number) =>
  page.getByRole("region", { name: `第 ${number} 題`, exact: true });
const score = (page: Page, number: number) => question(page, number).getByRole("spinbutton");
const prompt = (page: Page, number: number) =>
  question(page, number).getByRole("region", { name: "題目", exact: true });
const teacher = (page: Page) => page.getByRole("article", { name: labels.you, exact: true });
const replies = (page: Page) => page.getByRole("article", { name: labels.name, exact: true });
// With an empty draft the single action changes from Stop back to Send at the end of a turn.
const readyForNextTurn = async (page: Page) => {
  await expect(input(page)).toHaveValue("", REPLY);
  await expect(page.getByRole("button", { name: labels.send, exact: true })).toBeVisible(REPLY);
};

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
  kind: keyof typeof labels.tasks.kinds;
  page_context: { segments: { type: string; ids: { contest_id?: string } }[] } | null;
}

async function tasks(api: APIRequestContext): Promise<Task[]> {
  return (await json(await api.get(TASKS))).tasks;
}

async function waitForTask(exam: Exam, kind: Task["kind"], status: string): Promise<Task> {
  let match: Task;
  await expect(async () => {
    const jobs = (await exam.tasks()).filter((task) => task.kind === kind);
    expect(jobs).toHaveLength(1);
    [match] = jobs;
    expect(match.status).toBe(status);
  }).toPass(REPLY);
  return match!;
}

async function visitTask(page: Page, exam: Exam, task: Task) {
  const surface = { name: labels.tasks.tasks, exact: true };
  await page.getByRole("button", surface).click();
  const panel = page.getByRole("dialog", surface).or(page.getByRole("complementary", surface));
  const item = panel.getByRole("button", { name: task.title, exact: true });
  await expect(item).toBeVisible(REPLY);
  await item.click();
  await expect(page).toHaveURL((url) =>
    url.searchParams.get("task") === task.session_id && url.searchParams.get("exam") === exam.id,
  );
  await expect(teacher(page).first()).toHaveText(/\S/, REPLY);
  // A draft can be the first response, without any prose before it.
  if (task.status === "completed") await expect(replies(page).last()).toHaveText(/\S/, REPLY);
}

async function askAndVisitTask(page: Page, exam: Exam, instruction: string, kind: "revise" | "verify" = "revise") {
  await openAgent(page, exam);
  await sendAndWaitForReply(page, instruction);
  const task = await waitForTask(exam, kind, kind === "verify" ? "completed" : "awaiting_approval");
  await visitTask(page, exam, task);
  return task;
}

async function say(page: Page, text: string) {
  await input(page).fill(text);
  await page.getByRole("button", { name: labels.send, exact: true }).click();
  await expect(input(page)).toHaveValue("");
}

// A visible reply to this turn, not one left over from an earlier run.
async function sendAndWaitForReply(page: Page, text: string) {
  const count = await replies(page).count();
  await say(page, text);
  await expect(teacher(page).last()).toHaveText(text, REPLY);
  await expect(replies(page).nth(count)).toHaveText(/\S/, REPLY);
  await readyForNextTurn(page);
}

async function finished(page: Page, exam: Exam, task: Task) {
  const done = await waitForTask(exam, task.kind, "completed");
  expect(done.session_id).toBe(task.session_id);
  expect(done.run_id).toBe(task.run_id);
  await readyForNextTurn(page);
  await expect(replies(page).last()).toHaveText(/\S/, REPLY);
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
    const kind = create ? "generate" : "revise";
    await openAgent(page, exam);
    await sendAndWaitForReply(page, request);
    const waiting = await waitForTask(exam, kind, "awaiting_approval");

    // The main session accepts another turn while this child is paused.
    const mainMessage = "謝謝";
    await sendAndWaitForReply(page, mainMessage);
    const mainReplies = await replies(page).allInnerTexts();
    expect(await exam.tasks()).toMatchObject([{
      session_id: waiting.session_id, run_id: waiting.run_id, status: "awaiting_approval",
    }]);
    expect(await exam.questions()).toMatchObject(QUESTIONS);

    const proposal = await exam.proposal(waiting);
    await visitTask(page, exam, waiting);
    await expect(teacher(page).filter({ hasText: mainMessage })).toHaveCount(0);
    if (create) {
      const draft = page.getByRole("region", { name: labels.review.newQuestion, exact: true });
      await expect(draft).toContainText(proposal.prompt, REPLY);
      await draft.getByRole("button", { name: labels.review.apply, exact: true }).click();
    } else {
      expect(proposal.score).not.toBe(SECOND.score);
      expect(proposal.prompt).not.toBe(SECOND.prompt);
      await expect(score(page, 2)).toHaveValue(String(proposal.score), REPLY);
      await expect(prompt(page, 2)).toContainText(proposal.prompt);
      await decide(page, 2, "套用");
    }
    await finished(page, exam, waiting);
    expect(await exam.questions()).toMatchObject(create
      ? [...QUESTIONS, proposal]
      : [QUESTIONS[0], { ...SECOND, ...proposal }, QUESTIONS[2]],
    );

    const before = await tasks(api);
    const followUp = "這是同一份工作的追問";
    await sendAndWaitForReply(page, followUp);
    const next = await waitForTask(exam, kind, "completed");
    expect(next.session_id).toBe(waiting.session_id);
    expect(next.run_id).not.toBe(waiting.run_id);
    expect((await tasks(api)).map((row) => row.session_id).sort()).toEqual(
      before.map((row) => row.session_id).sort(),
    );
    await page.getByRole("button", { name: labels.tasks.back, exact: true }).click();
    await expect(page).toHaveURL((url) => !url.searchParams.has("task"));
    await expect(teacher(page)).toHaveText([request, mainMessage], REPLY);
    await expect(replies(page)).toHaveText(mainReplies, REPLY);
    await expect(teacher(page).filter({ hasText: followUp })).toHaveCount(0);
  });
}

test("two tasks can wait for separate reviews while chat stays available", async ({ page, exam, api }) => {
  const create = `出一題「${exam.name}」`;
  const revise = `修改「${exam.name}」第 2 題`;
  const direct = await api.post(TASKS, { data: { kind: "generate", instruction: create, request_id: "manual" } });
  expect(direct.status()).toBe(405);
  await openAgent(page, exam);
  await sendAndWaitForReply(page, create);
  await sendAndWaitForReply(page, revise);
  const generate = await waitForTask(exam, "generate", "awaiting_approval");
  const edit = await waitForTask(exam, "revise", "awaiting_approval");
  const pending = await exam.tasks();
  expect(pending.map((task) => task.status)).toEqual(["awaiting_approval", "awaiting_approval"]);
  expect(generate.session_id).not.toBe(edit.session_id);
  expect(await exam.questions()).toMatchObject(QUESTIONS);
  // Both review actions must be reachable from the main chat without opening a task first.
  for (const job of pending) {
    const review = labels.tasks.kinds[job.kind] + " · " + labels.tasks.status.awaiting_approval;
    await expect(page.getByRole("button", { name: review, exact: true })).toBeVisible(REPLY);
  }
  await sendAndWaitForReply(page, "謝謝");

  const draftEdit = await exam.proposal(edit);
  const draftAddition = await exam.proposal(generate);
  const editReview = labels.tasks.kinds[edit.kind] + " · " + labels.tasks.status.awaiting_approval;
  await page.getByRole("button", { name: editReview, exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("task") === edit.session_id);
  await expect(score(page, 2)).toHaveValue(String(draftEdit.score), REPLY);
  await decide(page, 2, "不採用");
  await finished(page, exam, edit);
  expect((await exam.tasks()).find((row) => row.session_id === generate.session_id)?.status).toBe("awaiting_approval");
  expect(await exam.questions()).toMatchObject(QUESTIONS);
  await page.getByRole("button", { name: labels.tasks.back, exact: true }).click();
  await expect(teacher(page)).toHaveText([create, revise, "謝謝"], REPLY);
  await expect(replies(page).last()).toHaveText(/\S/, REPLY);
  await visitTask(page, exam, generate);
  const draft = page.getByRole("region", { name: labels.review.newQuestion, exact: true });
  await expect(draft).toContainText(draftAddition.prompt, REPLY);
  await draft.getByRole("button", { name: labels.review.apply, exact: true }).click();
  await finished(page, exam, generate);
  expect(await exam.questions()).toMatchObject([...QUESTIONS, draftAddition]);
});

test("sidebar links keep the classroom and open the current exam behind chat on phones", async ({ page, exam }) => {
  const classroomPath = "/classrooms/" + exam.classroomId;
  const destination = (url: URL) =>
    url.pathname === "/agent" && url.searchParams.get("classroom") === exam.classroomId;
  const entry = { name: labels.workspaceLink, exact: true };
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto(classroomPath);
  await page.getByRole("navigation").getByRole("link", entry).click();
  await expect(page).toHaveURL(destination);
  await expect(input(page)).toBeVisible(REPLY);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(classroomPath + "/contest/" + exam.id + "/admin/publish");
  await expect(page.getByRole("link", entry)).toBeVisible(REPLY);
  await page.getByRole("button", { name: "開啟選單", exact: true }).click();
  await page.getByRole("complementary").getByRole("link", entry).click();
  await expect(page).toHaveURL((url) => destination(url) && url.searchParams.get("exam") === exam.id);
  await expect(input(page)).toBeVisible(REPLY);
  await page.getByRole("button", { name: labels.workspace.showNamed.replace("{{name}}", exam.name), exact: true }).click();
  await expect(page.getByRole("region", { name: labels.workspace.name, exact: true })).toBeVisible();
});

test("the task workspace opens from the desktop rail or phone avatar without losing the draft", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openAgent(page);
  await sendAndWaitForReply(page, "你好");
  const title = { name: labels.tasks.tasks, exact: true };
  const rail = page.getByRole("navigation", { name: labels.workspaceLink, exact: true });
  const sidebar = page.getByRole("complementary", title);
  const sheet = page.getByRole("dialog", title);
  const close = { name: labels.tasks.close, exact: true };
  const draft = ["請保留原文", "再翻譯第二題"].join("\n");
  const address = page.url();

  await input(page).fill(draft);
  await rail.getByRole("button", title).click();
  await expect(sidebar).toBeVisible();
  await expect(input(page)).toBeHidden();
  await sidebar.getByRole("button", close).click();
  await expect(input(page)).toHaveValue(draft);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rail).toBeHidden();
  await page.getByRole("button", title).click();
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return Math.abs(box.bottom - window.innerHeight) <= 1 && box.top > 0;
  })).toBe(true);
  await sheet.getByRole("button", close).click();
  await expect(sheet).toBeHidden();
  await expect(input(page)).toHaveValue(draft);
  await expect(page).toHaveURL(address);
});

test("a check marks the questions with a problem and leads to the field", async ({ page, exam }) => {
  await askAndVisitTask(page, exam, `檢查「${exam.name}」`, "verify");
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
  const task = await askAndVisitTask(page, exam, `修改「${exam.name}」第 2 題`);

  const proposal = await exam.proposal(task);
  expect(proposal.prompt).not.toBe(SECOND.prompt);
  await expect(score(page, 2)).toHaveValue(String(proposal.score), REPLY);
  await expect(prompt(page, 2)).toContainText(proposal.prompt);
  const adjusted = proposal.score + 1 === SECOND.score ? proposal.score + 2 : proposal.score + 1;
  await score(page, 2).fill(String(adjusted));
  await question(page, 2).getByRole("button", { name: "略過題目", exact: true }).click();
  await expect(question(page, 2).getByText("1 項修改", { exact: true })).toBeVisible();
  await decide(page, 2, "套用");

  await finished(page, exam, task);
  await expect(page.getByText("已套用：第 2 題", { exact: true })).toBeVisible();
  // What the server has, not what the form still shows.
  await page.reload();
  await expect(score(page, 2)).toHaveValue(String(adjusted));
  await expect(prompt(page, 2)).toContainText(SECOND.prompt);
  expect(await exam.questions()).toMatchObject([
    QUESTIONS[0],
    { ...SECOND, score: adjusted },
    QUESTIONS[2],
  ]);
});

test("of three changes in one round, two are applied and one is not", async ({ page, exam }) => {
  const task = await askAndVisitTask(page, exam, `修改「${exam.name}」第 1 到 3 題`);

  const changes = page.getByRole("list", { name: "修改", exact: true }).getByRole("button");
  await expect(changes).toHaveCount(3, REPLY);
  const proposedScore = async (number: number) => {
    const field = score(page, number);
    await expect(field).toBeVisible(REPLY);
    const value = Number(await field.inputValue());
    expect(value).toBeGreaterThan(0);
    expect(value).not.toBe(QUESTIONS[number - 1].score);
    return value;
  };
  const first = await proposedScore(1);
  await decide(page, 1, "套用");
  await proposedScore(2);
  await decide(page, 2, "不採用");
  const third = await proposedScore(3);
  await decide(page, 3, "套用");

  await finished(page, exam, task);
  await expect(page.getByText("已套用：第 1 題、第 3 題", { exact: true })).toBeVisible();
  await expect(page.getByText("未採用：1 項", { exact: true })).toBeVisible();
  expect(await exam.questions()).toMatchObject([
    { ...QUESTIONS[0], score: first },
    SECOND,
    { ...QUESTIONS[2], score: third },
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
  const task = await askAndVisitTask(page, exam, request);
  const initial = await exam.proposal(task);
  const brief = await teacher(page).first().innerText();
  const expectWaitingChange = async (device: Page) => {
    await expect(strip(device).getByRole("button", { name: "第 2 題，有修改", exact: true })).toBeVisible(REPLY);
    expect(await exam.proposal(task)).toEqual(revised);
    expect(revised.score).toBeLessThan(initial.score);
    expect(revised.prompt).not.toBe(initial.prompt);
    await expect(score(device, 2)).toHaveValue(String(revised.score));
    await expect(prompt(device, 2)).toContainText(revised.prompt);
    await expect(teacher(device)).toHaveText([brief, comment], REPLY);
  };

  await expect(score(page, 2)).toHaveValue(String(initial.score), REPLY);
  await say(page, comment);
  await expect.poll(async () => Number(await score(page, 2).inputValue()) || Infinity, REPLY).toBeLessThan(initial.score);
  const revised = await exam.proposal(task);
  await expectWaitingChange(page);
  await page.reload();
  await expectWaitingChange(page);
  expect(await exam.questions()).toMatchObject(QUESTIONS);

  const other = await browser.newPage({ baseURL, storageState: signIn });
  try {
    await other.goto(page.url());
    await expectWaitingChange(other);
    await decide(other, 2, "套用");
    await finished(other, exam, task);
  } finally {
    await other.close();
  }
  expect((await exam.questions())[1]).toMatchObject(revised);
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
    await expect(page).toHaveURL((url) =>
      url.pathname === "/classrooms" && url.searchParams.get("ai_session_id") === chatId,
    );

    // Within the same page load, with the panel open until now.
    await page.goBack();
    await expectOwnAddress();
    await sendAndWaitForReply(page, "你好");
    const reply = await replies(page).last().innerText();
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
    await expect(teacher(page)).toHaveText(["你好"]);
    await expect(replies(page).last()).toHaveText(reply, REPLY);
    await expectOwnAddress();
    expect(chatRequests).toEqual([]);
  } finally {
    const response = await api.delete(chat);
    expect.soft(response.ok(), `cleanup ${chat}: ${await response.text()}`).toBeTruthy();
  }
});

test("a message sent while the agent is answering waits and goes out by itself", async ({ page, api }) => {
  await openAgent(page);
  const first = "慢慢回答";
  const second = "謝謝";
  await say(page, first);
  const streamed = replies(page).first();
  await expect(streamed).toHaveText(/\S/, REPLY);
  const partial = await streamed.innerText();
  const snapshot = async () => json(await api.post("/api/v1/ai/agent-session/"));
  const { active_run: running } = await snapshot();
  expect(running?.status).toBe("running");

  await say(page, second);
  const takeBack = page.getByRole("button", { name: labels.queue.takeBack, exact: true });
  await expect(takeBack).toBeVisible();
  await expect(teacher(page)).toHaveText([first, second]);
  await expect(replies(page).nth(1)).toHaveText(/\S/, REPLY);
  await expect(takeBack).toBeHidden();
  await readyForNextTurn(page);

  const { messages, active_run } = await snapshot();
  expect(active_run).toBeNull();
  expect(messages).toHaveLength(4);
  expect(messages).toMatchObject([
    { role: "user", content: first, run_id: running.run_id },
    { role: "assistant", content: expect.stringMatching(/\S/), run_id: running.run_id },
    { role: "user", content: second, run_id: expect.any(String) },
    { role: "assistant", content: expect.stringMatching(/\S/), run_id: messages[2].run_id },
  ]);
  expect(messages[2].run_id).not.toBe(running.run_id);
  expect(messages[1].content.length).toBeGreaterThan(partial.length);
  await expect(replies(page)).toHaveText([messages[1].content, messages[3].content]);
});
