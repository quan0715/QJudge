import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium, expect } from "@playwright/test";

// First visit, signed out, no service worker. The previous build loaded 626,686
// gzip bytes in this scenario. Keep at least 30% of that cost off the login path.
const budget = 430_000;
const dist = resolve("dist");
const origin = "https://edu.test";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block" });
  const scripts = new Map();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/v1/auth/providers") {
      return route.fulfill({ json: { data: {
        providers: [], password_enabled: true, password_reset_enabled: true,
      }, meta: {} } });
    }
    if (url.pathname.startsWith("/api/")) {
      return route.fulfill({
        status: 401,
        json: { errors: [{ code: "missing_token", message: "Login required" }], meta: {} },
      });
    }
    const file = resolve(dist, request.isNavigationRequest() ? "index.html" : url.pathname.slice(1));
    assert(file.startsWith(dist + sep));
    try {
      if (file.endsWith(".js")) scripts.set(file, gzipSync(await readFile(file)).length);
      await route.fulfill({ path: file });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      errors.push("Missing asset " + url.pathname);
      await route.fulfill({ status: 404, body: "" });
    }
  });

  await page.goto(origin + "/login", { waitUntil: "networkidle" });
  await expect(page.getByTestId("auth-login-form")).toBeVisible();
  const bytes = [...scripts.values()].reduce((sum, size) => sum + size, 0);
  console.log("Login JS", scripts.size, "files,", bytes, "gzip bytes");
  assert(bytes > 0 && bytes <= budget, "Login JS must load within " + budget + " gzip bytes");

  // Check other locales after measuring the initial visit.
  for (const [button, language, title] of [
    ["語言", "English", "Login"],
    ["Language", "日本語", "ログイン"],
    ["言語", "한국어", "로그인"],
    ["언어", "繁體中文", "登入"],
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.getByRole("menuitem", { name: language, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
