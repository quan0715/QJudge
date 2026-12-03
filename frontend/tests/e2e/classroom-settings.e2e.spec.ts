/**
 * E2E: classroom create → settings rename → delete.
 * Requires a stack installed by ci/e2e-stack.sh + seed_e2e_data (teacher@example.com).
 *
 * Locators: data-testid plus stable field `#id` for Carbon inputs (fill targets the real control).
 */
import { expect, test } from "@playwright/test";
import { clearAuth, loginViaAPI } from "../helpers/auth.helper";
import { openCreateClassroomModal, readCreatedClassroomId } from "../helpers/exam-lifecycle.helper";

test.describe("Classroom settings E2E", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await clearAuth(page);
    await loginViaAPI(page, "teacher");
  });

  test("create, rename, delete", async ({ page }) => {
    const name = `e2e-classroom-${Date.now()}`;
    const renamed = `${name}-renamed`;

    await openCreateClassroomModal(page);

    // Fill by #id: Carbon may attach data-testid to a wrapper; controlled inputs need real input events on the field.
    await page.locator("#classroom-name").fill(name);
    await page.locator("#classroom-description").fill("e2e description");
    const createClassroomBtn = page
      .getByTestId("create-classroom-modal")
      .getByRole("button")
      .filter({ has: page.getByTestId("create-classroom-submit") });
    await expect(createClassroomBtn).toBeEnabled({ timeout: 5000 });

    const createClassroomResp = page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        res.url().includes("/api/v1/classrooms/") &&
        !res.url().includes("/join/"),
      { timeout: 20000 },
    );
    await createClassroomBtn.click();
    const created = await createClassroomResp;
    expect(
      created.ok(),
      created.ok() ? "" : await created.text().catch(() => "(empty body)"),
    ).toBeTruthy();

    const classroomId = await readCreatedClassroomId(created);
    const classroomUrl = new RegExp(`/classrooms/${classroomId}(?:[/?#]|$)`);
    await expect(page).toHaveURL(classroomUrl, { timeout: 20000 });

    await page.getByTestId("classroom-settings-gear").click();
    await expect(page.getByTestId("classroom-settings-name")).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#classroom-settings-name")).toHaveValue(name, { timeout: 15000 });

    const renamePatch = page.waitForResponse(
      (res) =>
        res.request().method() === "PATCH" &&
        res.url().includes(`/api/v1/classrooms/${classroomId}/`),
      { timeout: 30000 },
    );
    await page.locator("#classroom-settings-name").fill(renamed);
    await page.locator("#classroom-settings-name").press("Tab");
    const renameResp = await renamePatch;
    expect(
      renameResp.ok(),
      renameResp.ok() ? "" : await renameResp.text().catch(() => "(empty body)"),
    ).toBeTruthy();

    await page.getByTestId("classroom-settings-open-delete").click();
    await expect(page.getByTestId("classroom-delete-confirm-modal")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("classroom-delete-confirm-marker")).toBeVisible();
    await page
      .getByTestId("classroom-delete-confirm-modal")
      .getByRole("button")
      .filter({ has: page.getByTestId("classroom-delete-submit") })
      .click();

    // Deleting returns to /classrooms, which lands on another classroom or the empty state.
    await expect(page).not.toHaveURL(classroomUrl, { timeout: 20000 });
    await expect(page).toHaveURL(/\/classrooms(?:\/[^/?#]+)?(?:[?#]|$)/);
  });
});
