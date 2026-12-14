/**
 * Contest admin — paper exam & coding problem editor（seed_e2e_data + 教室綁定）。
 * 僅涵蓋基本點擊；拖曳／reorder／drop slot 另開案例時再加。
 * 選擇器：data-testid，不依賴 i18n 文案。
 */
import { test, expect } from "@playwright/test";
import { loginViaAPI } from "../helpers/auth.helper";
import { TEST_CONTESTS } from "../helpers/data.helper";
import {
  gotoContestProblemEditor,
  gotoPaperContestProblemEditor,
  importAllFromBank,
  confirmQuestionDeletion,
  expectSaveToBankModalVisible,
  waitCodingEditorShell,
  waitCodingSidebarMinProblems,
} from "../helpers/contest-editor.helper";

test.describe("Contest problem editor E2E", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await loginViaAPI(page, "teacher");
  });

  test.describe("Paper exam (E2E Exam Mode Contest)", () => {
    test.describe.configure({ mode: "serial" });

    test("add from bank via click", async ({ page }) => {
      await gotoPaperContestProblemEditor(page, TEST_CONTESTS.examMode.name);
      const before = await page.locator("[data-row-key]").count();

      await page.getByRole("button", { name: "新增題目", exact: true }).click();
      await page.getByRole("menuitem", { name: "從題庫匯入…" }).click();
      const dialog = page.getByRole("dialog", { name: "Import from Question Bank" });
      await expect(dialog).toBeVisible();
      const selectAll = dialog.getByRole("checkbox", { name: /^Select all visible/ });
      await expect(selectAll).toBeEnabled();
      await dialog.getByText(/^Select all visible/).click();
      await expect(selectAll).toBeChecked();
      await dialog.getByRole("button", { name: "Import Selected", exact: true }).click();

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBeGreaterThan(before);
      }).toPass({ timeout: 25000 });
    });

    test("add question type via click (single choice tile)", async ({ page }) => {
      await gotoPaperContestProblemEditor(page, TEST_CONTESTS.examMode.name);
      const before = await page.locator("[data-row-key]").count();

      await page.getByRole("button", { name: "新增題目", exact: true }).click();
      await page.getByRole("menuitem", { name: "單選題", exact: true }).click();

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBe(before + 1);
      }).toPass({ timeout: 20000 });
    });

    test("duplicate and delete an exam card", async ({ page }) => {
      await gotoPaperContestProblemEditor(page, TEST_CONTESTS.examMode.name);
      const before = await page.locator("[data-row-key]").count();
      const idsBefore = await page.locator("[data-row-key]").evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-row-key")!).filter(Boolean),
      );
      const firstId = idsBefore[0];
      expect(firstId).toBeTruthy();

      await page.getByRole("button", { name: "複製這題", exact: true }).click();

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBe(before + 1);
      }).toPass({ timeout: 20000 });

      const idsAfter = await page.locator("[data-row-key]").evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-row-key")!).filter(Boolean),
      );
      const dupId = idsAfter.find((id) => !idsBefore.includes(id));
      expect(dupId).toBeTruthy();
      await page.getByRole("button", { name: "刪除這題", exact: true }).click();
      await confirmQuestionDeletion(page);

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBe(before);
      }).toPass({ timeout: 20000 });
    });

    test("open save-to-bank modal from card", async ({ page }) => {
      await gotoPaperContestProblemEditor(page, TEST_CONTESTS.examMode.name);
      const firstId = await page.locator("[data-row-key]").first().getAttribute("data-row-key");
      expect(firstId).toBeTruthy();
      await page.getByRole("button", { name: "收錄到題庫", exact: true }).click();
      await expectSaveToBankModalVisible(page);
      await page.keyboard.press("Escape");
    });
  });

  test.describe("Coding (draft + published)", () => {
    test.describe.configure({ mode: "serial" });

    test("draft: add a blank coding problem from the add menu", async ({ page }) => {
      await gotoContestProblemEditor(page, TEST_CONTESTS.draftCodingEditor.name);
      await waitCodingEditorShell(page);
      const before = await page.locator("[data-row-key]").count();

      await page.getByRole("button", { name: "新增題目", exact: true }).click();
      await page.getByRole("menuitem", { name: "程式題", exact: true }).click();

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBeGreaterThan(before);
      }).toPass({ timeout: 25000 });
    });

    test("draft: import from the coding bank", async ({ page }) => {
      await gotoContestProblemEditor(page, TEST_CONTESTS.draftCodingEditor.name);
      await waitCodingEditorShell(page);
      const before = await page.locator("[data-row-key]").count();

      await importAllFromBank(page);

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBeGreaterThan(before);
      }).toPass({ timeout: 25000 });
    });

    // 已發布：題庫匯入再刪除（避免反覆跑 E2E 後 clone_problem slug 撞鍵導致複製 API 500）
    test("published: import from bank then delete the added problem", async ({ page }) => {
      await gotoContestProblemEditor(page, TEST_CONTESTS.active.name);
      await waitCodingSidebarMinProblems(page, 1);

      const before = await page.locator("[data-row-key]").count();
      const idsBefore = await page.locator("[data-row-key]").evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-row-key")!).filter(Boolean),
      );

      await importAllFromBank(page);

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBeGreaterThan(before);
      }).toPass({ timeout: 35000 });

      const idsAfter = await page.locator("[data-row-key]").evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-row-key")!).filter(Boolean),
      );
      const addedId = idsAfter.find((id) => !idsBefore.includes(id));
      expect(addedId).toBeTruthy();

      await page.locator(`[data-row-key="${addedId}"]`).first().click();
      await page.getByRole("button", { name: "刪除這題", exact: true }).click();
      await confirmQuestionDeletion(page);

      await expect(async () => {
        expect(await page.locator("[data-row-key]").count()).toBe(idsAfter.length - 1);
      }).toPass({ timeout: 20000 });
      await expect(page.locator(`[data-row-key="${addedId}"]`)).toHaveCount(0);
    });

    test("published: open save-to-bank from the editor header", async ({ page }) => {
      await gotoContestProblemEditor(page, TEST_CONTESTS.active.name);
      await waitCodingSidebarMinProblems(page, 1);

      await page.locator("[data-row-key]").first().click();
      const saveToBank = page.getByRole("button", { name: "收錄到題庫", exact: true });
      await expect(saveToBank).toBeVisible({ timeout: 20000 });
      // A problem already linked to the bank keeps the action disabled and says why.
      if (await saveToBank.isDisabled()) {
        await expect(saveToBank).toHaveAttribute("title", "此題已收錄至題庫");
        return;
      }
      await saveToBank.click();
      await expectSaveToBankModalVisible(page);
      await page.keyboard.press("Escape");
    });
  });
});
