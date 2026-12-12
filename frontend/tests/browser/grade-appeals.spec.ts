import { expect, test, type Page } from "@playwright/test";
import type { GradeAppealDetail } from "../../src/core/entities/gradeAppeal.entity";

const avatar = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="#4589ff"/></svg>');
const makeTicket = (id: number): GradeAppealDetail => ({
  id, exam_answer: id, student_id: id + 10, student_username: `Student ${id}`, student_avatar_url: id === 1 ? avatar : null,
  question_id: `q${id}`, question_order: id - 1, question_label: `1(${id === 1 ? "a" : "b"})`, question_prompt: "Explain the original answer.",
  status: id === 3 ? "closed" : "open", waiting_for: id === 3 ? null : "staff", created_at: "2026-10-03T00:00:00Z", closed_at: null, closed_by: null,
  last_message_at: "2026-10-03T00:00:00Z", current_score: 6, current_max_score: 10, answer_format: "plain_text",
  answer: { question_prompt: "Shared rules\n\nExplain the original answer.", answer: { text: "My original answer\n    a * b * c" }, question_type: "essay", question_options: [], feedback: "Please explain your reasoning." },
  messages: [{ id: 1, author_id: id + 10, author_username: `Student ${id}`, author_avatar_url: id === 1 ? avatar : null, content: `Please review ${id}`, created_at: "2026-10-03T00:00:00Z" }],
});

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(done => { release = done; });
  return { promise, release };
}

async function setup(page: Page) {
  let tickets = [makeTicket(1), makeTicket(2), makeTicket(3)];
  let sends = 0;
  let lists = 0;
  let details = 0;
  let readGate: ReturnType<typeof gate> | undefined;
  let writeGate: ReturnType<typeof gate> | undefined;
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "zh-TW"));
  await page.route("**/api/v1/users/me", route => route.fulfill({json: {data: {id:1, username:"Teacher", role:"teacher", profile:{avatar_url: avatar}}, meta:{}}}));
  await page.route("**/api/v1/contests/exam/grade-appeals/**", async route => {
    const request = route.request();
    const match = new URL(request.url()).pathname.match(/grade-appeals\/(?:(\d+)\/(messages\/|close\/)?)?$/)!;
    if (!match[1]) {
      lists++;
      const snapshot = tickets;
      await readGate?.promise;
      return route.fulfill({json:{data:snapshot, meta:{}}});
    }
    const id = Number(match[1]);
    let ticket = tickets.find(ticket => ticket.id === id)!;
    if (request.method() === "POST") {
      await writeGate?.promise;
      if (match[2] === "messages/") {
        sends++;
        // Keep the response pending long enough to exercise repeated submit clicks.
        await new Promise(resolve => setTimeout(resolve, 100));
        ticket = {...ticket, waiting_for:"student", messages:[...ticket.messages, {
          id: 2, author_id: 1, author_username:"Teacher", author_avatar_url:avatar,
          content:request.postDataJSON().content, created_at:"2026-10-03T01:00:00Z",
        }]};
      } else ticket = {...ticket, status:"closed", waiting_for:null, closed_by:1};
      tickets = tickets.map(current => current.id === id ? ticket : current);
    } else {
      details++;
      await readGate?.promise;
    }
    return route.fulfill({json:{data:ticket, meta:{}}});
  });
  return {
    closeElsewhere: (id: number) => {
      tickets = tickets.map(ticket => ticket.id === id
        ? { ...ticket, status: "closed", waiting_for: null, closed_by: 2 } : ticket);
    },
    counts: () => ({sends, lists, details}),
    holdReads: () => { readGate = gate(); return readGate.release; },
    holdWrites: () => { writeGate = gate(); return writeGate.release; },
  };
}
const row = (page: Page, id = 1) =>
  page.getByRole("row").filter({ has: page.getByRole("button", { name: `Student ${id}`, exact: true }) });
const review = (page: Page) => row(page).getByRole("button").last();

test("select an appeal, refresh a draft, reply once and see a remote closure", async ({page}) => {
  const api = await setup(page);
  await page.goto("/tests/browser/fixtures/grade-appeals.html");
  await expect(row(page, 3)).toContainText("已結案");
  await review(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", {name:"申訴對話"})).toBeVisible();
  await expect(page.getByText("Please review 1", {exact:true})).toBeVisible();
  const input = page.getByRole("textbox", {name:"複核回覆"});
  await input.fill("Reviewed original answer");
  const refresh = page.getByRole("button", {name:"Reset"});
  const releaseRefresh = api.holdReads();
  await refresh.click();
  await expect.poll(() => api.counts().details).toBe(2);
  await expect(input).toHaveCount(0);
  releaseRefresh();
  await expect(input).toHaveValue("Reviewed original answer");
  await page.getByRole("button", {name:"送出回覆"}).evaluate(element => {
    const button = element as HTMLButtonElement;
    button.click();
    button.click();
  });
  await expect(row(page)).toContainText("等待考生回覆");
  await expect(page.getByText("Reviewed original answer", {exact:true})).toBeVisible();
  expect(api.counts().sends).toBe(1);
  api.closeElsewhere(1);
  await refresh.click();
  await expect(page.getByText("此申訴已結案，可查閱對話。")).toBeVisible();
  await expect(row(page)).toContainText("已結案");
  await expect(input).toHaveCount(0);
});

test("a transient list error preserves the draft and denied access clears the conversation", async ({page}) => {
  await setup(page);
  await page.goto("/tests/browser/fixtures/grade-appeals.html");
  await review(page).click();
  const input = page.getByRole("textbox", {name:"複核回覆"});
  await input.fill("Keep this draft");
  const listUrl = "**/api/v1/contests/exam/grade-appeals/";
  const refresh = page.getByRole("button", {name:"Reset"});
  await page.route(listUrl, route => route.fulfill({status:503, json:{errors:[{code:"offline", message:"Offline"}]}}), {times:1});
  await Promise.all([page.waitForResponse(response => response.status() === 503), refresh.click()]);
  await expect(page.getByRole("region", {name:"成績申訴管理"})).toHaveAttribute("aria-busy", "false");
  await expect(input).toHaveValue("Keep this draft");
  await page.route(listUrl, route => route.fulfill({status:403, json:{errors:[{code:"forbidden", message:"Access denied"}]}}), {times:1});
  await refresh.click();
  await expect(row(page)).toHaveCount(0);
  await expect(input).toHaveCount(0);
  await expect(page.getByText("Please review 1", {exact:true})).toHaveCount(0);
});

test("mobile dark theme wraps expanded content without horizontal overflow", async ({page}, testInfo) => {
  await setup(page);
  await page.setViewportSize({width:390, height:844});
  await page.goto("/tests/browser/fixtures/grade-appeals.html?theme=g100");
  await review(page).click();
  await expect(page.getByText("Please review 1", {exact:true})).toBeVisible();
  await expect(page.getByRole("textbox")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.screenshot({path:testInfo.outputPath("appeals-mobile-dark.png"), fullPage:true});
});

for (const action of ["reply", "close"] as const) {
  test(`Reset cannot roll back a pending ${action} when old reads return last`, async ({page}) => {
    const api = await setup(page);
    await page.goto("/tests/browser/fixtures/grade-appeals.html");
    await review(page).click();
    await expect(page.getByText("Please review 1", {exact:true})).toBeVisible();
    const releaseWrites = api.holdWrites();
    const releaseReads = api.holdReads();
    if (action === "reply") await page.getByRole("textbox", {name:"複核回覆"}).fill("Reviewed original answer");
    await page.getByRole("button", {name:action === "reply" ? "送出回覆" : "結案", exact:true}).click();
    await page.getByRole("button", {name:"Reset", exact:true}).click();
    await expect.poll(() => api.counts().lists).toBe(2);
    releaseWrites();
    await expect(row(page)).toContainText(action === "reply" ? "等待考生回覆" : "已結案");
    releaseReads();
    // Wait for both Reset requests to settle before checking the final row and conversation.
    await expect(page.getByRole("region", {name:"成績申訴管理"})).toHaveAttribute("aria-busy", "false");
    await expect(page.getByRole("region", {name:"申訴對話"})).toBeVisible();
    await expect(row(page)).toContainText(action === "reply" ? "等待考生回覆" : "已結案");
    if (action === "reply") {
      await expect(page.getByText("Reviewed original answer", {exact:true})).toBeVisible();
      await expect(page.getByRole("textbox")).toHaveValue("");
    } else {
      await expect(page.getByText("此申訴已結案，可查閱對話。")).toBeVisible();
      await expect(page.getByRole("textbox")).toHaveCount(0);
    }
  });
}
