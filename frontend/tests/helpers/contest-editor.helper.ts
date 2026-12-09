import { expect, type Page } from "@playwright/test";
import { API_ENDPOINTS } from "./data.helper";
import { getContestClassroomId } from "./exam-precheck.helper";

async function authHeaders(page: Page): Promise<Record<string, string>> {
  const token = await page.evaluate(() => localStorage.getItem("token"));
  expect(token).toBeTruthy();
  return { Authorization: `Bearer ${token}` };
}

/** 同一 Playwright worker 內共用，避免每個測試都打 list API 觸發 429。 */
const contestIdByExactName = new Map<string, string>();

/**
 * Resolve contest UUID from list API by exact name (teacher/admin must have access).
 */
export async function findContestIdByName(page: Page, name: string): Promise<string> {
  const hit = contestIdByExactName.get(name);
  if (hit) return hit;

  const headers = await authHeaders(page);
  const listUrl = `${API_ENDPOINTS.contests.list}?scope=manage`;

  let lastStatus = 0;
  const maxAttempts = 12;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const resp = await page.request.get(listUrl, { headers });
    lastStatus = resp.status();
    if (lastStatus === 429) {
      await page.waitForTimeout(Math.min(20_000, 1500 * (attempt + 1)));
      continue;
    }
    expect(resp.ok(), `contest list failed: ${lastStatus}`).toBeTruthy();
    const body = await resp.json();
    const list = Array.isArray(body) ? body : body.results ?? body.data ?? [];
    const contest = list.find((c: { name?: string }) => c?.name === name);
    expect(contest, `contest not found: ${name}`).toBeTruthy();
    const id = String(contest.id);
    contestIdByExactName.set(name, id);
    return id;
  }

  throw new Error(`contest list rate-limited or failed after retries (last HTTP ${lastStatus})`);
}

/**
 * Open contest admin problem editor tab (requires contest bound to a classroom).
 */
export async function gotoContestProblemEditor(page: Page, contestName: string): Promise<void> {
  const contestId = await findContestIdByName(page, contestName);
  const classroomId = await getContestClassroomId(page, contestId);
  await page.goto(
    `/classrooms/${classroomId}/contest/${contestId}/admin?panel=problem_editor`,
    { waitUntil: "domcontentloaded" },
  );
  await expect(page).toHaveURL((url) =>
    url.pathname === `/classrooms/${classroomId}/contest/${contestId}/admin/compose` &&
    url.searchParams.get("workbench_mode") === "edit",
  );
}

/**
 * 舊紙本書籤會轉至工作台；等題目列表載入後才操作。
 */
export async function gotoPaperContestProblemEditor(
  page: Page,
  contestName: string,
  minQuestions = 2,
): Promise<void> {
  await gotoContestProblemEditor(page, contestName);
  await expect(async () => {
    expect(await page.locator("[data-row-key]").count()).toBeGreaterThanOrEqual(minQuestions);
  }).toPass({ timeout: 90000 });
}

/** 新增題目選單 → 從題庫匯入：在匯入視窗全選目前題庫的題目後匯入。 */
export async function importAllFromBank(page: Page): Promise<void> {
  await page.getByRole("button", { name: "新增題目", exact: true }).click();
  await page.getByRole("menuitem", { name: "從題庫匯入…" }).click();
  const dialog = page.getByRole("dialog", { name: "Import from Question Bank" });
  await expect(dialog).toBeVisible();
  const selectAll = dialog.getByRole("checkbox", { name: /^Select all visible/ });
  await expect(selectAll).toBeEnabled({ timeout: 20000 });
  await dialog.getByText(/^Select all visible/).click();
  await expect(selectAll).toBeChecked();
  await dialog.getByRole("button", { name: "Import Selected", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 20000 });
}

/** 程式題編輯器：題目清單的「新增題目」已出現（代表 shell 已掛載）。 */
export async function waitCodingEditorShell(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "新增題目", exact: true })).toBeVisible({ timeout: 60000 });
}

/** 等候側欄至少 N 筆題目（接在 draft 長流程後載入較慢時，先確認 URL 再等 toolbar）。 */
export async function waitCodingSidebarMinProblems(page: Page, min: number): Promise<void> {
  await waitCodingEditorShell(page);
  await expect(async () => {
    expect(await page.locator("[data-row-key]").count()).toBeGreaterThanOrEqual(min);
  }).toPass({ timeout: 60000 });
}

/** SaveToBankModal 可能有多個掛在 DOM，只斷言可見實例。 */
export async function expectSaveToBankModalVisible(page: Page): Promise<void> {
  const modal = page.getByTestId("save-to-bank-modal").filter({ visible: true }).first();
  await expect(modal).toBeVisible({ timeout: 10000 });
}

/** Carbon Modal footer: primary action is typically the last button。DOM 上可能有多個 confirm-modal 殘留，只操作可見者。 */
export async function submitConfirmModal(page: Page): Promise<void> {
  const modal = page.getByTestId("confirm-modal").filter({ visible: true }).first();
  await expect(modal).toBeVisible({ timeout: 10000 });
  await modal.locator(".cds--modal-footer button").last().click();
}
