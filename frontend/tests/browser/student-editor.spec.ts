import { expect, test } from "@playwright/test";

test("submission previews share the editor preference independently of the site and system theme", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/**", route => route.abort());
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const background = ".monaco-editor .monaco-editor-background";
  const editor = page.locator(background).first();
  const dialog = page.getByRole("dialog", { name: "繳交詳情" });
  const preview = dialog.locator("pre[aria-label]");
  const color = () => editor.evaluate(node => getComputedStyle(node).backgroundColor);
  const open = async () => {
    await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
    await page.getByRole("button", { name: /答案錯誤.*C\+\+/ }).click();
    await expect(preview).toBeVisible();
    await expect(preview.locator("code")).toContainText("main");
    await expect(preview.locator(".hljs-keyword").first()).toBeVisible();
    await expect(dialog.locator(".monaco-editor")).toHaveCount(0);
  };

  await expect(editor).toBeVisible({ timeout: 15000 });
  const light = await color();
  await open();
  await expect(editor).toHaveCSS("background-color", light);
  await expect(preview).toHaveCSS("background-color", light);
  await dialog.getByRole("tab", { name: "測試結果" }).click();
  await expect(dialog.getByRole("group", { name: "輸出比較" })).toBeVisible();
  await dialog.getByRole("button", { name: /^#5 / }).click();
  await expect(dialog.getByText("隱藏測資", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "輸出比較" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(editor).toHaveCSS("background-color", light);

  await page.getByRole("button", { name: "考試設定" }).click();
  await page.getByRole("button", { name: /^編輯器主題/ }).click();
  await page.getByRole("menuitemradio", { name: "深色" }).click();
  await expect(editor).not.toHaveCSS("background-color", light);
  const dark = await color();
  await page.getByRole("button", { name: "考試設定" }).click();
  await page.route("https://cdn.jsdelivr.net/**", route => route.abort());
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: /切換(淺|深)色模式/ }).click();
  await expect(editor).toHaveCSS("background-color", dark);
  await page.reload();
  await expect(editor).toHaveCSS("background-color", dark);
  await open();
  await expect(preview).toHaveCSS("background-color", dark);
  await dialog.getByRole("button", { name: "關閉" }).click();
  await expect(editor).toHaveCSS("background-color", dark);
});

test("custom cases can be added, tested, duplicated from samples and deleted", async ({ page }, testInfo) => {
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const cases = page.getByRole("tab", { name: "測資" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const input = page.getByRole("textbox", { name: "輸入", exact: true });
  const expected = page.getByRole("textbox", { name: "預期輸出" });

  await cases.click();
  await button("新增測資").click();
  await expect(input).toBeFocused();
  await expect(button("範例 1")).toHaveText("#1");
  await expect(button("自訂 4")).toHaveText("#4");
  await expect(button("自訂 4")).toHaveAttribute("title", "自訂 4");
  await input.fill("8 9");
  await expected.fill("17");
  await button("測試").click();
  await expect(page.getByText("4 / 4", { exact: true })).toBeVisible();

  await cases.click();
  await button("範例 1").click();
  await button("複製為自訂測資").click();
  await expect(input).toHaveValue("5 3");
  await expect(expected).toHaveValue("8");
  await expect(input).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("custom-chips.png") });
  await button("刪除測資").click();
  await expect(button("自訂 5")).toHaveCount(0);
  await expect(input).toHaveValue("8 9");
  await expect(expected).toHaveValue("17");
  await expected.fill("16");
  await button("測試").click();
  const panel = page.getByRole("tabpanel", { name: "結果" });
  await expect(panel).toContainText("通過 3 / 4");
  const failed = panel.getByRole("button", { name: /#4 WA/ });
  await expect(failed).toHaveAttribute("aria-pressed", "false");
  await expect(panel.getByRole("group", { name: "輸出比較" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("partial.png"), animations: "disabled" });
  await failed.click();
  await expect(panel.getByRole("group", { name: "輸出比較" })).toBeVisible();
  await expect(panel.getByRole("group", { name: "輸出比較" })).toBeInViewport({ ratio: .95 });
  await expect(failed).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("diff.png"), animations: "disabled" });
});

test("run opens a terminal that accepts successive lines without submitting", async ({ page }) => {
  const lines: string[] = [];
  const requests: string[] = [];
  await page.route("**/terminal/", async route => {
    const command = route.request().postDataJSON();
    requests.push(command.action);
    if (command.action === "start") {
      expect(command.code).toContain("cin >> a >> b");
      expect(command.language).toBe("cpp");
    } else {
      expect(command.session).toBe("same-process");
    }
    if (command.action === "input") lines.push(command.line);
    await route.fulfill({ json: {
      session: "same-process", status: lines.length === 2 ? "finished" : "running",
      output: ["a = ", "a = 8\nb = ", "a = 8\nb = 9\n17\n"][lines.length],
    } });
  });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const outputBar = page.getByRole("tablist", { name: "執行輸出" }).locator("../..");
  const run = outputBar.getByRole("button", { name: "執行", exact: true });
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  await run.click();
  await expect(outputBar.getByRole("button", { name: "停止", exact: true })).toBeVisible();
  const log = page.getByRole("log");
  const input = log.getByRole("textbox", { name: "程式輸入" });
  await expect(input).toBeFocused();
  await input.fill("42");
  await page.getByRole("tab", { name: "測資" }).click();
  await expect(log).toBeHidden();
  await page.getByRole("tab", { name: "終端機" }).click();
  await expect(input).toHaveValue("42");
  await input.clear();
  const prompt = log.getByText("a =", { exact: true });
  await log.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  const label = await prompt.boundingBox();
  const field = await input.boundingBox();
  expect(field!.x).toBeCloseTo(label!.x + label!.width, 0);
  expect(field!.y).toBeCloseTo(label!.y, 0);
  await page.keyboard.type("8");
  await input.press("Enter");
  await expect(log).toContainText("b =");
  await input.blur();
  await log.click();
  await expect(input).toBeFocused();
  await page.keyboard.type("9");
  await input.press("Enter");
  await expect(page.getByRole("log")).toContainText("17");
  await expect(page.getByText("執行完成", { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0);
  await expect(run).toBeVisible();
  expect(lines).toEqual(["8", "9"]);
  expect(requests.filter(action => action === "start")).toHaveLength(1);
});

test("terminal follows the app theme while the editor keeps its own theme", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/**", route => route.abort());
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("qjudge.editor.theme", "dark"));
  await page.route("**/terminal/", route => route.fulfill({
    json: { session: "theme", status: "running", output: "a = " },
  }));
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const editor = page.locator(".monaco-editor .monaco-editor-background").first();
  const background = (node: Element) => getComputedStyle(node).backgroundColor;
  const editorColor = await editor.evaluate(background);
  await page.getByRole("button", { name: "執行", exact: true }).click();
  const log = page.getByRole("log");
  const input = log.getByRole("textbox");
  await input.fill("42");
  const surface = page.getByRole("main");
  const light = await surface.evaluate(background);
  await expect(log).toHaveCSS("background-color", light);
  expect(light).not.toBe(editorColor);

  const toggle = page.getByRole("button", { name: /切換(淺|深)色模式/ });
  await toggle.click();
  await expect(surface).not.toHaveCSS("background-color", light);
  await expect(log).toHaveCSS("background-color", await surface.evaluate(background));
  await expect(editor).toHaveCSS("background-color", editorColor);
  await toggle.click();
  await expect(log).toHaveCSS("background-color", light);
  await expect(input).toHaveValue("42");
});

test("stacked panes bring results and history into view without hiding hand-in", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1024 });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "交卷", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "測試", exact: true }).click();
  await expect(page.getByRole("tab", { name: "結果" })).toBeInViewport();
  await expect(page.getByRole("tabpanel")).toBeInViewport({ ratio: 0.8 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "提交紀錄" }).click();
  await expect(page.getByRole("button", { name: /答案錯誤.*C\+\+/ })).toBeInViewport();
});

test("shows one hundred results with matching colours on locked cases", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop layout");
  await page.goto("/tests/browser/fixtures/student-rail.html?cases=100&problem=B");
  const submit = page.getByRole("button", { name: "提交", exact: true });
  const panel = page.getByRole("tabpanel", { name: "結果" });
  const chips = panel.getByRole("group", { name: "測資" }).getByRole("button");
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  await submit.click();
  await expect(chips).toHaveCount(100);
  await expect(panel.getByRole("heading", { name: "判題中" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("hundred-waiting.png") });
  await expect(panel).toContainText("通過 80 / 100", { timeout: 10000 });
  await expect(chips.nth(9)).toBeEnabled();
  await expect(chips.nth(10)).toBeDisabled();
  await expect(chips.nth(98)).toHaveAccessibleName(/#99 WA.*隱藏/);
  await expect(chips.nth(98)).toBeDisabled();
  await expect(chips.last()).toBeInViewport({ ratio: 1 });
  expect(await chips.evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("hundred-mixed.png"), animations: "disabled" });
  const backgrounds = await chips.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
  expect(backgrounds[0]).not.toBe(backgrounds[6]);
  expect(backgrounds[98]).toBe(backgrounds[0]);
  expect(backgrounds[99]).toBe(backgrounds[6]);
  await page.getByRole("button", { name: /^A / }).first().click();
  await submit.click();
  await expect(panel).toContainText("100 / 100", { timeout: 10000 });
  await expect(panel.getByRole("heading", { name: /AC/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("hundred-ac.png"), animations: "disabled" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await chips.last().scrollIntoViewIfNeeded();
  await expect(chips.last()).toBeInViewport();
  expect(await chips.last().evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});

test("keeps twenty chips aligned as the verdict arrives and adapts to a narrower editor", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop layout");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/tests/browser/fixtures/student-rail.html?cases=20");
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "提交", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "結果" });
  const chips = panel.getByRole("group", { name: "測資" }).getByRole("button");
  const positions = () => chips.evaluateAll(nodes => nodes.map(node => {
    const { x, y } = node.getBoundingClientRect();
    return [Math.round(x), Math.round(y)];
  }));
  await expect(chips).toHaveCount(20);
  await expect(chips.first()).toBeDisabled();
  await panel.evaluate(el => Promise.all(el.parentElement!.getAnimations().map(animation => animation.finished)));
  const waiting = await positions();
  expect(new Set(waiting.map(([x]) => x)).size).toBe(10);
  expect(new Set(waiting.map(([, y]) => y)).size).toBe(2);
  // Inspect the visible prefix while the second row is still waiting.
  await expect(chips.nth(4)).toBeEnabled({ timeout: 10000 });
  const prefix = await panel.evaluate(node => ({
    chips: Array.from(node.querySelectorAll('[role="group"] button'), el => el.getAttribute("data-case-state")),
    track: Array.from(node.querySelectorAll("span[data-case-state]"), el => el.getAttribute("data-case-state")),
  }));
  const next = prefix.chips.indexOf("pending");
  expect(next).toBeGreaterThanOrEqual(5);
  expect(prefix.chips.slice(0, next)).toEqual(Array(next).fill("passed"));
  expect(prefix.chips.slice(next)).toEqual(Array(20 - next).fill("pending"));
  expect(prefix.track).toEqual(prefix.chips);
  expect(await positions()).toEqual(waiting);
  await expect(panel).toContainText("20 / 20", { timeout: 10000 });
  expect(await positions()).toEqual(waiting);
  await expect(chips.nth(9)).toBeEnabled();
  await expect(chips.nth(10)).toBeDisabled();
  await page.getByRole("button", { name: "考試設定", exact: true }).click();
  await expect.poll(async () => new Set((await positions()).map(([x]) => x)).size).toBe(5);
  await expect(chips.last()).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("twenty-narrow.png"), animations: "disabled" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(chips.last()).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("keeps pending chips still with one continuous indicator and distinguishes graded and test runs", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/student-rail.html");
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  const panel = page.getByRole("tabpanel", { name: "結果" });
  const chips = panel.getByRole("group", { name: "測資" }).getByRole("button");
  const action = (name: string) => page.getByRole("button", { name, exact: true });

  await action("提交").click();
  await expect(panel.getByRole("heading", { name: "判題中" })).toBeVisible();
  await expect(panel).toContainText("計入成績");
  await expect(action("正式提交")).toHaveAttribute("aria-busy", "true");
  await expect(chips).toHaveCount(6);
  await expect(chips.first()).toBeDisabled();
  await expect(chips.last()).toBeDisabled();
  const motion = await panel.evaluate(node => {
    const loops = node.getAnimations({ subtree: true }).filter(animation => animation.effect?.getTiming().iterations === Infinity);
    return {
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      loops: loops.map(animation => animation.effect?.getTiming().easing),
      chipAnimations: node.querySelector('[role="group"]')!.getAnimations({ subtree: true }).length,
    };
  });
  expect(motion.chipAnimations).toBe(0);
  expect(motion.loops).toHaveLength(motion.reduced ? 0 : 1);
  await expect(chips.first()).toBeEnabled();
  await expect(chips.last()).toBeDisabled();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await action("考試設定").click();
  await action("測試").click();
  await expect(panel.getByRole("heading", { name: "測試中" })).toBeVisible();
  await expect(panel).toContainText("不計分");
  await expect(chips).toHaveCount(3);
  await expect(chips.first()).toBeDisabled();
  expect(await panel.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(chips.first()).toBeEnabled();
  expect(await chips.last().isEnabled()).toBe(true);
});

test("first AC celebrates once and offers the next unsolved problem without switching", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop navigation");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const question = (label: RegExp) => page.getByRole("navigation", { name: "導覽" }).getByRole("button", { name: label });
  const action = (name: string) => page.getByRole("button", { name, exact: true });
  const panel = page.getByRole("tabpanel");
  const first = panel.locator("[data-first-ac]");
  await question(/^D /).click();
  await action("測試").click();
  await expect(panel.getByRole("button", { name: /#1 AC/ })).toBeEnabled();
  await expect(first).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /下一題/ })).toHaveCount(0);

  await action("提交").click();
  await expect(panel.getByRole("heading", { name: "判題中" })).toBeVisible();
  await expect(first).toBeVisible();
  const sparkAnimation = await first.locator("strong").evaluate(el => getComputedStyle(el, "::before").animationName);
  expect(sparkAnimation).toContain("sparks");
  await page.screenshot({ path: info.outputPath("first-ac.png") });
  await expect(action("下一題 B")).toBeVisible();
  await expect(panel.getByRole("button", { name: /#6 AC/ })).toBeDisabled();
  await action("提交").click();
  await expect(panel.getByRole("heading", { name: "判題中" })).toBeVisible();
  await expect(action("下一題 B")).toBeVisible();
  await expect(first).toHaveCount(0);
  await action("下一題 B").click();
  await expect(page.getByRole("heading", { name: /兩數之差/ })).toBeVisible();
  await question(/^D /).click();
  await page.getByRole("tab", { name: "結果" }).click();
  await expect(action("下一題 B")).toBeVisible();
  await expect(first).toHaveCount(0);
});

test("empty submission history follows the current problem until its first submission", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop history rail");
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const history = page.getByRole("complementary", { name: "提交紀錄" });
  const empty = history.getByText("尚無提交紀錄", { exact: true });
  const question = (label: RegExp) => page.getByRole("navigation", { name: "導覽" }).getByRole("button", { name: label });
  await question(/^D /).click();
  await page.getByRole("button", { name: "提交紀錄", exact: true }).click();
  await expect(empty).toBeVisible();
  await question(/^A /).click();
  await expect(history.getByRole("button", { name: /通過.*C\+\+/ })).toBeVisible();
  await expect(empty).toHaveCount(0);
  await question(/^D /).click();
  await expect(empty).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "提交", exact: true }).click();
  const accepted = page.locator("[data-first-ac]");
  await expect(accepted.getByRole("button", { name: "下一題 B" })).toBeVisible();
  expect(await accepted.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(history.getByRole("button", { name: /通過.*C\+\+/ })).toBeVisible();
  await expect(empty).toHaveCount(0);
});

test("opens current results with locked chips and separate desktop history", async ({ page }, testInfo) => {
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const panel = page.getByRole("tabpanel");
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("tab", { name: "提交紀錄" })).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await button("提交").click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("6 / 6");
  await expect(panel.getByRole("button", { name: /#4 AC/ })).toBeDisabled();
  await expect(panel.getByRole("button", { name: /#1 AC/ })).toHaveAttribute("aria-pressed", "false");
  await panel.evaluate(node => Promise.all(node.getAnimations({ subtree: true })
    .filter(animation => animation.effect?.getTiming().iterations === 1).map(animation => animation.finished)));
  await page.screenshot({ path: testInfo.outputPath("output-accepted.png"), animations: "disabled" });
  await button("提交紀錄").click();
  const history = page.getByRole("complementary", { name: "提交紀錄" });
  await expect(history.getByRole("button", { name: /通過.*C\+\+/ })).toHaveCount(2);
  await expect(panel).toContainText("6 / 6");
  await page.screenshot({ path: testInfo.outputPath("history.png"), animations: "disabled" });
  await button("提交").click();
  await expect(history.getByRole("button", { name: /通過.*C\+\+/ })).toHaveCount(3);
  await button("提交紀錄").click();
  await button("測試").click();
  await expect(panel).toContainText("3 / 3");
  await page.screenshot({ path: testInfo.outputPath("output-test.png"), animations: "disabled" });
  await page.getByRole("button", { name: /^B / }).first().click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: /^C / }).first().click();
  await expect(page.getByRole("tabpanel", { name: "結果" })).toBeVisible();
  await page.getByRole("button", { name: /^D / }).first().click();
  await expect(panel).toHaveCount(0);
  for (const width of [1024, 820, 390]) {
    await page.setViewportSize({ width, height: 768 });
    const bar = page.getByRole("tablist", { name: "執行輸出" }).locator("../..");
    await expect(button("提交")).toBeVisible();
    expect(await bar.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test("keeps the coding actions on the output bar and the folded timer at bottom left", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop layout");
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const actions = page.getByRole("group", { name: /^A / });
  const outputBar = page.getByRole("tablist", { name: "執行輸出" }).locator("../..");
  const timer = page.getByRole("timer");
  const toggle = page.getByRole("button", { name: /展開側欄|收合側欄/ });
  const submit = outputBar.getByRole("button", { name: "提交", exact: true });
  const settings = page.getByRole("button", { name: "考試設定", exact: true });
  const question = page.getByRole("button", { name: /^A .*AC/ });
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  await expect(actions.getByRole("button")).toHaveText(["執行", "測試", "提交"]);
  await expect(page.locator('[data-exam-tour="rail"]').getByRole("button", { name: "提交", exact: true })).toHaveCount(0);
  const passed = await question.getByText("A", { exact: true }).evaluate(el => getComputedStyle(el).backgroundColor);
  expect(passed).not.toBe(await question.evaluate(el => getComputedStyle(el).backgroundColor));
  await page.screenshot({ path: testInfo.outputPath("editor-1366-expanded.png") });
  await page.getByRole("button", { name: "收合側欄" }).click();
  await expect(question).toHaveText("");
  const check = question.locator("svg").locator("..");
  await expect(check).toHaveCSS("background-color", passed);
  await page.getByRole("button", { name: /^B / }).first().click();
  await expect(question).not.toHaveAttribute("aria-current");
  await expect(check).toHaveCSS("background-color", passed);
  await question.click();
  await expect(outputBar.getByRole("button", { name: "測試" })).toBeVisible();
  await outputBar.getByRole("button", { name: "測試" }).focus();
  await expect(page.getByRole("tooltip")).toContainText("不計分");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await question.click();
  for (const width of [1366, 1180, 1024, 1440]) {
    await page.setViewportSize({ width, height: 768 });
    for (const state of ["closed", "settings"]) {
      if (state === "settings") await settings.click();
      await page.mouse.move(0, 700);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished.catch(() => {})));
      });
      await expect(timer).toBeInViewport({ ratio: 1 });
      expect(await timer.boundingBox()).toEqual({ x: 0, y: 720, width: 48, height: 48 });
      expect(await toggle.boundingBox()).toMatchObject({ x: 0, y: 0, width: 48, height: 48 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      const bar = (await outputBar.boundingBox())!;
      const action = (await submit.boundingBox())!;
      expect(bar.height).toBe(48);
      expect(action.height).toBe(48);
      expect(action.x + action.width).toBeCloseTo(bar.x + bar.width, 0);
      expect(action.y + action.height).toBeCloseTo(bar.y + bar.height, 0);
      const buttons = await actions.getByRole("button").evaluateAll(nodes => nodes.map(node => {
        const { left, right, top, height } = node.getBoundingClientRect();
        return { left, right, top, height };
      }));
      for (const [index, button] of buttons.entries()) {
        expect(button.height).toBe(48);
        expect(button.top).toBe(action.y);
        if (index) expect(button.left).toBe(buttons[index - 1].right);
      }
      expect(await outputBar.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath("editor-" + width + "-" + state + ".png") });
      if (state === "settings") await page.getByRole("button", { name: "關閉", exact: true }).click();
    }
  }
});

test("keeps icon-only hand-in at the top right and confirms before finishing", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop layout");
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const handIn = page.getByRole("button", { name: "交卷", exact: true });
  const confirm = page.getByRole("button", { name: "確定交卷", exact: true });
  await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 15000 });
  for (const collapsed of [false, true]) {
    if (collapsed) {
      await page.getByRole("button", { name: "收合側欄" }).click();
      await page.getByRole("button", { name: /切換(淺|深)色模式/ }).click();
    }
    await expect(handIn).toBeEnabled();
    await expect(handIn).toHaveText("");
    await expect(handIn.locator("svg")).toBeVisible();
    await expect.poll(() => handIn.boundingBox()).toMatchObject({ x: page.viewportSize()!.width - 48, y: 0, width: 48, height: 48 });
    await expect(page.locator('[data-exam-tour="rail"] > :first-child')).toHaveAccessibleName("交卷");
    await expect.poll(() => page.locator('[data-exam-tour="clock"]:visible').boundingBox())
      .toMatchObject({ x: 0, width: collapsed ? 48 : 240, height: 48 });
    await expect(handIn).toBeInViewport({ ratio: 1 });
    const idle = await handIn.evaluate(el => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, color: style.color };
    });
    await handIn.hover();
    await expect(handIn).toHaveCSS("background-color", idle.color);
    await expect(handIn.locator("svg")).not.toHaveCSS("color", idle.color);
    await page.screenshot({ path: testInfo.outputPath(collapsed ? "hand-in-hover-dark.png" : "hand-in-hover.png") });
    await page.mouse.move(100, 100);
    await expect(handIn).toHaveCSS("background-color", idle.background);
    await expect(handIn).toHaveCSS("color", idle.color);
    await handIn.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(handIn).toBeFocused();
    await expect(handIn).toHaveCSS("background-color", idle.color);
    await handIn.click();
    await expect(confirm).toBeVisible();
    if (!collapsed) {
      await page.getByRole("button", { name: "回到作答" }).click();
      await expect(confirm).toBeHidden();
    }
  }
  await confirm.click();
  await expect(page.getByRole("heading", { name: "交卷成功" })).toBeVisible();
});
