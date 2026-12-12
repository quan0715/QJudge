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
