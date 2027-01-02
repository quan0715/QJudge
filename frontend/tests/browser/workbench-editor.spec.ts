import { checkFieldSpacing, fieldSpacingIssues } from "./field-spacing";
import { expect, test, type Locator, type Page } from "@playwright/test";

// Real editor components; every API request stays inside this synthetic browser test.
test.beforeEach(async ({ page }) => {
  const classroom = { uuid: "class", name: "合成教室" };
  const questions = [
    { id: "q1", contest: "fixtures", question_type: "single_choice", prompt: "計算 $2+3$ 的值。", options: ["4", "5"], correct_answer: 1, explanation: "相加得 5。", score: 5, order: 0, answer_format: "plain_text" },
    { id: "q2", contest: "fixtures", question_type: "essay", prompt: "請說明你的推導過程。", options: [], correct_answer: "寫出計算步驟。", explanation: "", score: 10, order: 1, answer_format: "plain_text" },
  ];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/users/me") return route.fulfill({ json: { data: { id: 1, username: "fixture-teacher", role: "teacher" }, meta: {} } });
    if (path === "/api/v1/users/me/preferences") return route.fulfill({ json: {
      data: {
        profile: { display_name: "Teacher", avatar_url: null },
        preferences: { preferred_language: "zh-TW", preferred_theme: "light", editor_font_size: 14, editor_tab_size: 4 },
        onboarding_completed_at: null,
      }, meta: {},
    } });
    if (path === "/api/v1/classrooms/class/") return route.fulfill({ json: { data: classroom, meta: {} } });
    if (path === "/api/v1/classrooms/") return route.fulfill({ json: {
      data: [classroom], meta: { pagination: { count: 1, previous: null, next: null } },
    } });
    if (path.endsWith("/problems/binding-1/")) return route.fulfill({ json: {
      id: "problem-1", title: "A + B", description: "輸入兩個整數並輸出總和。", difficulty: "easy", time_limit: 1000, memory_limit: 256,
      samples: [{ input: "1 2", output: "3" }], test_cases: [{ input: "1 2", output: "3", is_sample: true, is_hidden: false }], language_configs: [],
    } });
    if (path.endsWith("/exam-questions/")) return route.fulfill({ json: questions });
    if (path.endsWith("/exam-paper/")) return route.fulfill({ json: { questions, groups: [] } });
    if (path.endsWith("/exam-questions/q1/") && route.request().method() === "PATCH") {
      Object.assign(questions[0], route.request().postDataJSON());
      return route.fulfill({ json: questions[0] });
    }
    if (path.endsWith("/exam-paper/q1/") && route.request().method() === "PATCH") {
      Object.assign(questions[0], route.request().postDataJSON().question);
      return route.fulfill({ json: { kind: "question", id: "q1", question: questions[0] } });
    }
    if (path.includes("/all-answers/")) return route.fulfill({ json: { data: [], meta: { count: 0, projection: "grading" } } });
    if (path.endsWith("/translations/")) return route.fulfill({ json: { can_edit: true, questions: [] } });
    return route.fulfill({ json: [] });
  });
});

test("switches questions and opens the selected student's answer on a phone", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Exercises touch navigation at phone width");
  await page.setViewportSize({ width: 390, height: 844 });
  const students = [
    { user_id: 11, username: "amy", display_name: "Amy" },
    { user_id: 12, username: "ben", display_name: "Ben" },
  ];
  await page.route("**/contests/fixtures/participants/", route => route.fulfill({ json: students }));
  await page.route("**/contests/fixtures/exam-answers/all-answers/?**", route => route.fulfill({ json: {
    data: students.map(student => ({
      id: student.user_id, participant_user_id: student.user_id, question_id: "q2",
      answer: { text: student.display_name + " 的推導過程" }, score: null, feedback: "",
    })),
    meta: { count: students.length, projection: "grading" },
  } }));

  await page.goto("/tests/browser/fixtures/workbench-editor.html?grading_question=q1");
  const strip = page.getByRole("navigation", { name: "題目", exact: true });
  await expect(strip.getByRole("button", { name: /^1\./ })).toHaveAttribute("aria-current", "page");
  const secondQuestion = strip.getByRole("button", { name: /^2\./ });
  await secondQuestion.tap();
  await expect(secondQuestion).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/[?&]grading_question=q2(?:&|$)/);

  const answers = page.getByRole("region", { name: "作答", exact: true });
  const ben = answers.getByRole("button", { name: /^Ben/i });
  await ben.tap();
  await expect(ben).toHaveAttribute("aria-expanded", "true");
  await expect(answers.getByText("Ben 的推導過程", { exact: true })).toBeVisible();
  await expect(answers.getByRole("button", { name: /^Amy/i })).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(/[?&]grading_student=12(?:&|$)/);
});

test("cancelling an edit preserves a saved manual grade and feedback", async ({ page }) => {
  await page.route("**/contests/fixtures/participants/", route => route.fulfill({ json: [
    { user_id: 12, username: "ben", display_name: "Ben" },
  ] }));
  await page.route("**/contests/fixtures/exam-answers/all-answers/?**", route => route.fulfill({ json: {
    data: [{
      id: 31, participant_user_id: 12, question_id: "q2", answer: { text: "推導過程" },
      score: "7", feedback: "部分正確", graded_by_username: "fixture-teacher",
      graded_at: "2026-12-01T10:00:00Z", is_ai_graded: false,
    }],
    meta: { count: 1, projection: "grading" },
  } }));
  const gradeWrites: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().includes("/exam-answers/31/")) {
      gradeWrites.push(request.url());
    }
  });

  await page.goto("/tests/browser/fixtures/workbench-editor.html?grading_question=q2");
  const answers = page.getByRole("region", { name: "作答", exact: true });
  const student = answers.getByRole("button", { name: /^Ben/i });
  await student.click();
  const score = answers.getByRole("textbox", { name: "分數", exact: true });
  const feedback = answers.getByRole("textbox", { name: "評語（選填）" });
  await expect(score).toHaveValue("7");
  await score.fill("4");
  await feedback.fill("尚未儲存");
  await answers.getByRole("button", { name: "取消", exact: true }).click();
  await expect(student).toHaveAttribute("aria-expanded", "false");
  await student.click();
  await expect(score).toHaveValue("7");
  await expect(feedback).toHaveValue("部分正確");
  expect(gradeWrites).toEqual([]);
});

test("confirms a score policy against the selected contest and refreshes its saved state", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/workbench-editor.html?grading_question=q1");
  const policy = page.getByRole("button", { name: "分數政策", exact: true });
  await policy.click();
  await page.getByRole("menuitem", { name: "設為送分", exact: true }).click();
  const saved = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname === "/api/v1/contests/fixtures/exam-questions/q1/");
  await page.getByRole("button", { name: "確認套用", exact: true }).click();
  expect((await saved).postDataJSON()).toMatchObject({ score_policy: "full_marks", existing_grades_action: "keep" });
  await policy.click();
  await expect(page.getByRole("menuitem", { name: /✓.*送分/ })).toBeDisabled();
});

test("field spacing flags misaligned columns but allows stacked controls", async ({ page }) => {
  await page.setContent(`
    <main style="display:flex;align-items:start;gap:16px">
      <div>
        <div style="display:grid;gap:4px">
          <span id="type-label" style="line-height:18px">Type</span>
          <button aria-haspopup="menu" style="height:40px">Public</button>
        </div>
        <small style="display:block;margin-top:8px">Type hint</small>
      </div>
      <div data-pt-field style="display:grid;gap:4px">
        <label style="line-height:20px">Weight</label>
        <input type="number" style="box-sizing:border-box;height:32px" aria-describedby="hint">
        <p id="hint" style="margin:0">Weight hint</p>
      </div>
    </main>`);
  const scope = page.getByRole("main");
  const issues = await fieldSpacingIssues(scope);
  expect(issues).toEqual([
    expect.stringContaining("control top"),
    expect.stringContaining("control height"),
    expect.stringContaining("hint top"),
  ]);
  await scope.evaluate((node) => { node.style.flexDirection = "column"; });
  await checkFieldSpacing(scope);
});

test("field spacing in the test case editor", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/workbench-editor.html?coding=1");
  await page.getByRole("tab", { name: "評分", exact: true }).click();
  await page.getByRole("button", { name: "新增測試案例" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#tc-output").fill("42");
  for (const width of [page.viewportSize()!.width, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await checkFieldSpacing(dialog);
  }
});

test("changes the test case type through the segmented choice and updates weights", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/workbench-editor.html?coding=1");
  await page.getByRole("tab", { name: "評分", exact: true }).click();
  await page.getByRole("button", { name: "新增測試案例" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#tc-output").fill("42");
  await dialog.getByRole("slider").fill("24");
  await expect(dialog.getByRole("spinbutton")).toHaveValue("24");
  await dialog.getByRole("spinbutton").fill("25");
  await expect(dialog.getByRole("slider")).toHaveValue("25");
  await dialog.getByRole("radio", { name: /^隱藏/ }).click();
  await expect(dialog.getByRole("radio", { name: /^隱藏/ })).toBeChecked();
  await dialog.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(page.getByText("隱藏 25%", { exact: true })).toBeVisible();
});

test("coding Markdown keeps the selection and renders formatted text after fullscreen", async ({ page, isMobile }, testInfo) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?coding=1");
  await page.getByRole("button", { name: "編輯文字：題目描述" }).click();
  const input = page.getByRole("textbox", { name: "題目描述" });
  await input.fill("輸入兩個整數並輸出總和。");
  await input.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 6));
  await page.getByRole("button", { name: "全螢幕", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "粗體" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(input).toHaveValue("輸入**兩個整數**並輸出總和。");
  await expect(page.getByRole("button", { name: "全螢幕", exact: true })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("coding-markdown.png"), animations: "disabled" });
  const done = page.getByRole("button", { name: "顯示排版：題目描述" });
  await done.click();
  await expect(page.getByRole("button", { name: "編輯文字：題目描述" }).locator("strong")).toHaveText("兩個整數");
});

test("opens the existing coding content, test-case and language controls inside the workbench", async ({ page }, testInfo) => {
  await page.goto("/tests/browser/fixtures/workbench-editor.html?coding=1");
  await expect(page.getByRole("textbox", { name: "題目標題", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "題目描述", exact: true })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "配分", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "評分", exact: true }).click();
  await expect(page.getByText("測試案例", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "設定", exact: true }).click();
  await expect(page.getByText("程式語言設定", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("workbench-coding.png") });
});

function centerY(element: Locator) {
  return element.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.y + box.height / 2;
  });
}

test("classroom navigation keeps long titles and actions on the grid", async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem("edu_sidebar_collapsed", "false"));
  if (isMobile) await page.setViewportSize({ width: 390, height: 740 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?classroom");
  const create = page.getByTestId("classroom-create-contest-btn");
  await expect(create).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "QJudge @Edu" })).toHaveCount(0);
  if (isMobile) await page.getByRole("button", { name: "開啟選單" }).click();
  const trigger = page.getByTestId("classroom-switcher-trigger");
  await expect(trigger).toHaveAccessibleName("資料結構與演算法設計實習課程（跨系合班授課）");
  const sidebar = page.getByRole("navigation").filter({ has: trigger });
  await expect(sidebar.getByTestId("classroom-create-contest-btn")).toHaveCount(0);
  await expect(sidebar.getByTestId("classroom-settings-gear")).toBeInViewport();
  const exam = sidebar.getByRole("link", { name: "考試", exact: true });
  await expect(exam).toHaveAttribute("aria-current", "page");
  // The drawer translates during entry. Measure each inset in one layout snapshot.
  const inset = (element: typeof sidebar) => element.evaluate(node => {
    const nav = node.closest("nav");
    if (!nav) throw new Error("Missing classroom navigation");
    return node.getBoundingClientRect().left - nav.getBoundingClientRect().left;
  });
  await expect(page.getByRole("link", { name: "QJudge @Edu", includeHidden: true })).toHaveCount(0);
  const toggle = sidebar.getByRole("button", { name: isMobile ? "關閉選單" : "收合側欄" });
  expect(await centerY(trigger)).toBeCloseTo(await centerY(toggle), 0);
  expect(await inset(trigger.locator("span").first())).toBeCloseTo(24, 0);
  expect(await inset(trigger.getByText(/資料結構/))).toBeCloseTo(56, 0);
  expect(await inset(exam.getByText("考試"))).toBeCloseTo(56, 0);
  expect(await sidebar.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  if (isMobile) await page.keyboard.press("Escape");
  else {
    const title = page.getByRole("heading", { name: "考試", level: 2 });
    const row = await centerY(title);
    expect(await centerY(toggle)).toBeCloseTo(row, 0);
    expect(await centerY(create)).toBeCloseTo(row, 0);
    await toggle.click();
    const expand = sidebar.getByRole("button", { name: "展開側欄" });
    await expect(expand).toBeVisible();
    expect(await centerY(expand)).toBeCloseTo(row, 0);
    expect(await centerY(title)).toBeCloseTo(row, 0);
    expect(await centerY(page.getByRole("heading", { level: 1 }))).toBeCloseTo(row, 0);
    expect(await centerY(create)).toBeCloseTo(row, 0);
  }
  await create.click();
  await expect(page.getByLabel("合成操作")).toHaveText("建立考試");
});

async function openExamWorkspace(page: Page) {
  await page.route("**/contests/fixtures/", route => route.fulfill({ json: {
    id: "fixtures", name: "合成考卷", status: "draft", contest_type: "paper_exam",
    permissions: { can_edit_contest: true }, current_user_role: "owner", problems: [],
  } }));
  await page.goto("/tests/browser/fixtures/workbench-editor.html?workspace");
}

test("exam navigation aligns subpages with the parent label in the sidebar and drawer", async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem("edu_sidebar_collapsed", "false"));
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openExamWorkspace(page);
  if (isMobile) {
    await page.getByRole("button", { name: "開啟選單" }).click();
    await page.getByRole("tab", { name: "考試步驟" }).click();
  } else {
    // The question list registers as a secondary panel and folds the main sidebar.
    await expect(page.getByRole("complementary", { name: "題目" })).toBeVisible();
    await page.getByRole("button", { name: "展開側欄" }).click();
  }
  const parent = page.getByRole("link", { name: /^準備/ });
  const child = page.getByRole("link", { name: "題目編輯", exact: true });
  await expect(child).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "QJudge @Edu", includeHidden: true })).toHaveCount(0);
  const sidebar = page.getByRole("navigation").filter({ has: parent });
  const labelInset = (link: typeof child, text: string) => link.getByText(text, { exact: true }).evaluate(label =>
    label.getBoundingClientRect().left - label.closest("nav")!.getBoundingClientRect().left);
  expect(await labelInset(parent, "準備")).toBeCloseTo(56, 0);
  expect(await labelInset(child, "題目編輯")).toBeCloseTo(56, 0);
  const before = page.url();
  await sidebar.getByRole("button", { name: "展開成績子項目" }).click();
  const grades = sidebar.getByRole("link", { name: "成績表", exact: true });
  await expect(grades).toBeVisible();
  await expect(child).toBeHidden();
  expect(await labelInset(grades, "成績表")).toBeCloseTo(56, 0);
  const guide = await grades.evaluate(link => {
    const marker = link.closest('[role="group"]')!.querySelector("a svg")!.getBoundingClientRect();
    const rule = getComputedStyle(link, "::before");
    const x = link.getBoundingClientRect().left + parseFloat(rule.left);
    return {
      distance: Math.abs(x - (marker.left + marker.width / 2)),
      height: parseFloat(rule.height),
      width: parseFloat(rule.width),
    };
  });
  expect(guide.distance).toBeLessThanOrEqual(1);
  expect(guide.height).toBeGreaterThan(0);
  expect(guide.width).toBe(1);
  if (!isMobile) {
    await grades.hover();
    const row = await grades.evaluate(link => {
      const parent = link.closest('[role="group"]')!.querySelector("a")!;
      const rect = link.getBoundingClientRect();
      const nav = link.closest("nav")!.getBoundingClientRect();
      return {
        leading: rect.left - nav.left,
        trailing: nav.right - rect.right,
        iconInset: parent.querySelector("svg")!.getBoundingClientRect().left - rect.left,
      };
    });
    expect(row.leading).toBeGreaterThan(0);
    expect(row.leading).toBeCloseTo(row.trailing, 0);
    expect(row.iconInset).toBeGreaterThanOrEqual(12);
  }
  expect(page.url()).toBe(before);
  expect(await sidebar.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  if (isMobile) {
    await sidebar.getByRole("button", { name: "關閉選單" }).click();
    await expect(page.getByRole("button", { name: "開啟選單" })).toHaveAttribute("aria-expanded", "false");
  } else {
    const heading = page.getByRole("complementary", { name: "題目" }).getByRole("heading").first();
    const row = await centerY(heading);
    const collapse = sidebar.getByRole("button", { name: "收合側欄" });
    expect(await centerY(collapse)).toBeCloseTo(row, 0);
    expect(await centerY(sidebar.getByRole("link", { name: "返回教室" }))).toBeCloseTo(row, 0);
    await collapse.click();
    const expand = sidebar.getByRole("button", { name: "展開側欄" });
    await expect(expand).toBeVisible();
    expect(await centerY(expand)).toBeCloseTo(row, 0);
    await expect(sidebar.getByRole("link", { name: "返回教室" })).toHaveAttribute("href", "/classrooms/class");
    await expect(child).toHaveAttribute("aria-current", "page");
    await expect(grades).toHaveCount(0);
    const icon = (link: Locator) => link.locator("svg:visible").evaluate(node => {
      const { x, width } = node.getBoundingClientRect();
      return { center: x + width / 2, width };
    });
    const phase = await icon(parent);
    const subpage = await icon(child);
    expect(subpage.center).toBeCloseTo(phase.center, 0);
    expect(subpage.width).toBeLessThan(phase.width);
    const capsule = await parent.evaluate(link => {
      const node = link.closest("[data-rail]")!;
      const background = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo).backgroundColor;
      const siblings = Array.from(link.closest("ol")!.querySelectorAll("[data-rail]")).filter(el => el !== node);
      const selected = node.querySelector('a[aria-current="page"]')!;
      const rect = node.getBoundingClientRect();
      return {
        otherGroups: siblings.filter(el => background(el) === background(node)).length,
        radius: parseFloat(getComputedStyle(node).borderRadius),
        containsPage: rect.bottom >= selected.getBoundingClientRect().bottom,
        group: background(node),
        selected: background(selected, "::before"),
        phase: background(link, "::before"),
      };
    });
    expect(capsule.otherGroups).toBe(0);
    expect(capsule.group).not.toBe("rgba(0, 0, 0, 0)");
    expect(capsule.selected).not.toBe("rgba(0, 0, 0, 0)");
    expect(capsule.radius).toBeGreaterThan(0);
    expect(capsule.containsPage).toBe(true);
    expect(capsule.selected).not.toBe(capsule.group);
    expect(capsule.selected).not.toBe(capsule.phase);
    await child.hover();
    const hit = await child.evaluate(link => {
      const box = link.getBoundingClientRect();
      const rail = link.closest("nav")!.getBoundingClientRect();
      const fill = getComputedStyle(link, "::before");
      const start = box.left + parseFloat(fill.left);
      const end = box.right - parseFloat(fill.right);
      return { width: box.width, height: box.height, gap: rail.right - end, center: (start + end) / 2 };
    });
    expect(hit.width).toBeGreaterThanOrEqual(40);
    expect(hit.height).toBeGreaterThanOrEqual(40);
    expect(hit.gap).toBeGreaterThanOrEqual(4);
    expect(hit.center).toBeCloseTo(subpage.center, 0);
    await expand.click();
    await expect(sidebar.getByRole("button", { name: "收合準備子項目" })).toBeVisible();
  }
});

test("keeps the drawer and draft when switching phases fails to save", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone drawer");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/exam-paper/q1/", route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 400, json: { detail: "無法儲存變更" } })
    : route.fallback());
  await openExamWorkspace(page);
  const menu = page.getByRole("button", { name: "開啟選單" });
  const choice = page.getByRole("radio", { name: "A", exact: true });
  const failure = page.waitForResponse(res => res.status() === 400 && res.url().includes("/exam-paper/q1/"));
  await choice.tap();
  await menu.tap();
  await page.getByRole("tab", { name: "考試步驟" }).tap();
  await page.getByRole("button", { name: "展開成績子項目" }).tap();
  const grades = page.getByRole("link", { name: "成績表", exact: true });
  await grades.tap();
  await failure;
  await expect(grades).toBeVisible();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/compose\?edit_item=q1/);
  await page.keyboard.press("Escape");
  await expect(choice).toBeChecked();
});

test("exports from the toolbar and opens the student flow from the exam sidebar", async ({ page }, testInfo) => {
  await page.goto("/tests/browser/fixtures/workbench-editor.html?edit_item=q1");
  await expect(page.getByRole("main", { name: "題目編輯" })).toBeVisible();
  await page.getByRole("button", { name: "匯出檔案", exact: true }).click();
  await expect(page.getByLabel("合成操作")).toHaveText("匯出");
  await page.screenshot({ path: testInfo.outputPath("workbench-editor-light.png") });

  await openExamWorkspace(page);
  const preview = page.getByRole("link", { name: "體驗考試流程" });
  await expect(preview).toHaveAttribute("href", "/classrooms/class/contest/fixtures/exam-preview");
  await page.context().route("**/classrooms/class/contest/fixtures/exam-preview", route => route.fulfill({ body: "preview" }));
  const [popup] = await Promise.all([page.context().waitForEvent("page"), preview.click()]);
  await expect(popup).toHaveURL(/fixtures\/exam-preview$/);
  await popup.close();
});

test("saves a changed answer before switching to the next question", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?edit_item=q1");
  const saved = page.waitForRequest((request) => request.method() === "PATCH" && request.url().includes("/exam-paper/q1/"));
  const choice = page.getByRole("radio", { name: "A", exact: true });
  await choice.focus();
  await page.keyboard.press("Space");
  await expect(choice).toBeChecked();
  await page.getByRole("button", { name: /下一題 2/ }).click();
  expect((await saved).postDataJSON().question.correct_answer).toBe(0);
  await expect(page).toHaveURL(/edit_item=q2/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^2\./);
  await page.getByRole("tab", { name: "評分", exact: true }).click();
  await expect(page.getByRole("heading", { name: "評分參考答案" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("workbench-editor-dark.png") });
});

test("mobile editor switches drawer levels and saves before selecting another question", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone drawer");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?shell&edit_item=q1");
  const menu = page.getByRole("button", { name: "開啟選單" });
  const list = page.getByRole("navigation", { name: "題目", exact: true });
  const editor = page.getByRole("main", { name: "題目編輯" });
  await expect(editor).toBeVisible();
  await expect(list).toBeHidden();
  await expect(page.getByRole("button", { name: "刪除這題" })).toBeInViewport({ ratio: 1 });
  const saved = page.waitForRequest(request => request.method() === "PATCH" && request.url().includes("/exam-paper/q1/"));
  const choice = page.getByRole("radio", { name: "A", exact: true });
  await choice.tap();
  await expect(choice).toBeChecked();
  await menu.tap();
  await expect(list).toBeVisible();
  await expect(list.locator('[data-row-key="q1"] button[aria-current] svg')).toBeVisible();
  await expect(list.getByRole("button", { name: /拖曳排序/ }).first()).toBeVisible();
  await page.getByRole("tab", { name: "考試步驟" }).tap();
  await expect(list).toBeHidden();
  await page.getByRole("button", { name: "展開成績子項目" }).tap();
  await expect(page.getByRole("link", { name: "成績表", exact: true })).toBeVisible();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "展開準備子項目" }).tap();
  await page.getByRole("link", { name: "題目編輯", exact: true }).tap();
  await expect(list).toBeVisible();
  await list.locator('[data-row-key="q2"] button[data-navigation]').tap();
  expect((await saved).postDataJSON().question.correct_answer).toBe(0);
  await expect(page).toHaveURL(/edit_item=q2/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(editor.getByRole("heading", { level: 1 })).toHaveText(/^2[.]/);
  await menu.tap();
  await expect(list.locator('[data-row-key="q2"] button[aria-current]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(menu).toHaveCount(0);
  await expect(list).toBeVisible();
  await expect(page.locator('[data-row-key="q2"]')).toHaveCount(1);
});

test("phone coding editor keeps the question list and add menu inside the drawer", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone drawer");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?shell&coding=1");
  await expect(page.getByRole("textbox", { name: "題目標題" })).toBeVisible();
  await page.getByRole("button", { name: "開啟選單" }).tap();
  await expect(page.getByRole("tab", { name: "題目列表" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "新增題目", exact: true }).tap();
  await page.getByRole("menuitem", { name: /從題庫匯入/ }).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "題目", exact: true })).toBeHidden();
});

test("a long paper follows the current question across the drawer breakpoint", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone drawer");
  const questions = Array.from({ length: 18 }, (_, index) => ({
    id: "q" + (index + 1), contest: "fixtures", question_type: "essay", prompt: "試題 " + (index + 1),
    score: 5, order: index, options: [], correct_answer: "", explanation: "", answer_format: "plain_text",
  }));
  await page.route("**/exam-paper/", route => route.fulfill({ json: { questions, groups: [] } }));
  await page.setViewportSize({ width: 673, height: 640 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?shell&edit_item=q18");
  const current = page.locator('[data-row-key="q18"] button[aria-current]');
  await expect(current).toBeVisible();
  await page.setViewportSize({ width: 672, height: 640 });
  await page.getByRole("button", { name: "開啟選單" }).tap();
  await expect(current).toBeInViewport({ ratio: 1 });
  const list = page.getByRole("navigation", { name: "題目", exact: true });
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "考試步驟" }).tap();
  await page.getByRole("tab", { name: "題目列表" }).tap();
  await expect(current).toBeInViewport({ ratio: 1 });
  await current.tap();
  await expect(page.getByRole("button", { name: "開啟選單" })).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(/edit_item=q18/);
});

test("choice text stays level with its letter and actions, and edits independently of the answer", async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/tests/browser/fixtures/workbench-editor.html?shell&edit_item=q1");
  const options = page.getByRole("region", { name: "選項與正確答案" });
  await expect(options).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(options.getByText("點擊編輯")).toHaveCount(0);
  for (const [letter, value] of [["A", "4"], ["B", "5"]]) {
    const edit = options.getByRole("button", { name: "編輯文字：選項 " + letter });
    const centers = await Promise.all([
      options.getByRole("radio", { name: letter }),
      edit.getByText(value, { exact: true }),
      edit.locator("svg").last(),
      options.getByRole("button", { name: "刪除選項 " + letter }),
    ].map(locator => locator.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.top + rect.height / 2;
    })));
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
  }
  const editA = options.getByRole("button", { name: "編輯文字：選項 A" });
  await editA.getByText("4", { exact: true }).click();
  const input = options.getByRole("textbox", { name: "選項 A" });
  await expect(input).toBeFocused();
  await input.fill("這個選項有一段比較長的文字，應該在窄螢幕自動換行且不影響正確答案。");
  await options.getByRole("button", { name: "顯示排版：選項 A" }).click();
  await expect(editA).toContainText("自動換行");
  await expect(options.getByRole("radio", { name: "B" })).toBeChecked();
  expect(await options.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

for (const conflict of [false, true]) {
  test(`manual grade withdrawal preserves other answers and handles ${conflict ? "conflict" : "success"}`, async ({ page, isMobile }) => {
    const students = [{ user_id: 12, username: "ben", display_name: "Ben" }, { user_id: 13, username: "ann", display_name: "Ann" }];
    const answers = students.map(({ user_id }, index) => ({
      id: 31 + index, participant_user_id: user_id, question_id: "q2", answer: { text: "推導過程" },
      score: "7" as string | null, feedback: "部分正確", graded_by_username: "teacher", is_ai_graded: false,
    }));
    const writes: unknown[] = [];
    await page.route("**/contests/fixtures/participants/", route => route.fulfill({ json: students }));
    await page.route("**/exam-answers/all-answers/?**", route => route.fulfill({ json: {
      data: answers, meta: { count: 2, projection: "grading" },
    } }));
    await page.route("**/exam-answers/*/ungrade/", route => {
      writes.push([new URL(route.request().url()).pathname, route.request().postDataJSON()]);
      Object.assign(answers[0], conflict ? { score: "9", feedback: "複評" } : { score: null, feedback: "" });
      return route.fulfill({ status: conflict ? 409 : 200, json: conflict
        ? { errors: [{ code: "grade_conflict", message: "changed", field: null, details: {} }], meta: {} }
        : { data: answers[0], meta: {} } });
    });
    await page.goto("/tests/browser/fixtures/workbench-editor.html?grading_question=q2");
    const press = (name: string | RegExp) => {
      const button = page.getByRole("button", { name, exact: true });
      return isMobile ? button.tap() : button.click();
    };
    await press(/^Ben/);
    const score = page.getByRole("textbox", { name: "分數", exact: true });
    const feedback = page.getByRole("textbox", { name: "評語（選填）" });
    await press("撤回評分");
    const dialog = page.getByRole("alertdialog", { name: /撤回 Ben 第 2 題的評分/ });
    await expect(dialog).toContainText("學生作答會保留");
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(score).toHaveValue("7");
    await expect(feedback).toHaveValue("部分正確");
    expect(writes).toEqual([]);
    await press("撤回評分");
    await press(/確認撤回$/);
    await expect(score).toHaveValue(conflict ? "9" : "");
    await expect(feedback).toHaveValue(conflict ? "複評" : "");
    expect(writes).toEqual([["/api/v1/contests/fixtures/exam-answers/31/ungrade/", { expected_score: 7, expected_feedback: "部分正確" }]]);
    if (conflict) await expect(page.getByText("評分已變更，未撤回。")).toBeVisible();
    else await expect(page.getByRole("button", { name: /^Ben/ })).toContainText("未批改");
    await press(/^Ann/);
    await expect(score).toHaveValue("7");
  });
}
