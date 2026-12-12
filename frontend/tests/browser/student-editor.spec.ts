import { expect, test } from "@playwright/test";

test("submission previews share the editor preference independently of the site and system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const background = ".monaco-editor .monaco-editor-background";
  const editor = page.locator(background).first();
  const dialog = page.getByRole("dialog", { name: "繳交詳情" });
  const color = () => editor.evaluate(node => getComputedStyle(node).backgroundColor);
  const open = async () => {
    await page.getByRole("tab", { name: "提交紀錄" }).click();
    await page.getByRole("button", { name: /答案錯誤.*C\+\+/ }).click();
    await expect(dialog.locator(background).first()).toBeVisible();
  };

  await expect(editor).toBeVisible();
  const light = await color();
  await open();
  await expect(editor).toHaveCSS("background-color", light);
  await expect(dialog.locator(background).first()).toHaveCSS("background-color", light);
  await dialog.getByRole("tab", { name: "測試結果" }).click();
  await expect(dialog.getByRole("group", { name: "輸出比較" })).toBeVisible();
  await dialog.getByRole("button", { name: /^#5 / }).click();
  await expect(dialog.getByText("隱藏測資", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "輸出比較" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(editor).toHaveCSS("background-color", light);

  await page.getByRole("button", { name: "考試設定" }).click();
  await page.getByLabel("編輯器主題").selectOption("dark");
  await expect(editor).not.toHaveCSS("background-color", light);
  const dark = await color();
  await page.getByRole("button", { name: "考試設定" }).click();
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: /切換(淺|深)色模式/ }).click();
  await expect(editor).toHaveCSS("background-color", dark);
  await page.reload();
  await expect(editor).toHaveCSS("background-color", dark);
  await open();
  await expect(dialog.locator(background).first()).toHaveCSS("background-color", dark);
  await dialog.getByRole("button", { name: "關閉" }).click();
  await expect(editor).toHaveCSS("background-color", dark);
});

test("custom cases can be added, tested, duplicated from samples and deleted", async ({ page }) => {
  await page.goto("/tests/browser/fixtures/student-rail.html");
  const cases = page.getByRole("tab", { name: "測資" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const input = page.getByRole("textbox", { name: "輸入", exact: true });
  const expected = page.getByRole("textbox", { name: "預期輸出" });

  await cases.click();
  await button("新增測資").click();
  await expect(input).toBeFocused();
  await input.fill("8 9");
  await expected.fill("17");
  await button("測試").click();
  await expect(page.getByText("通過 4 / 4", { exact: true })).toBeVisible();

  await cases.click();
  await button("範例 1").click();
  await button("複製為自訂測資").click();
  await expect(input).toHaveValue("5 3");
  await expect(expected).toHaveValue("8");
  await button("刪除測資").click();
  await expect(button("自訂 2")).toHaveCount(0);
  await expect(input).toHaveValue("8 9");
  await expect(expected).toHaveValue("17");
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
      output: lines.length === 2 ? "8\n9\n17\n" : lines.join("\n"),
    } });
  });
  await page.goto("/tests/browser/fixtures/student-rail.html");
  await page.getByRole("button", { name: "執行", exact: true }).click();
  const input = page.getByRole("textbox", { name: "程式輸入" });
  await expect(input).toBeFocused();
  await input.fill("8");
  await input.press("Enter");
  await expect(page.getByRole("log")).toContainText("8");
  await input.fill("9");
  await input.press("Enter");
  await expect(page.getByRole("log")).toContainText("17");
  await expect(page.getByText("執行完成", { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0);
  expect(lines).toEqual(["8", "9"]);
  expect(requests.filter(action => action === "start")).toHaveLength(1);
});
