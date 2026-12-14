/**
 * E2E Tests for Authentication
 *
 * Tests login, registration, logout, and unauthorized access protection.
 * Locators: data-testid.
 * Note: NYCU SSO is not tested here as it requires external OAuth flow.
 */

import { test, expect } from "@playwright/test";
import {
  login,
  logout,
  loginViaAPI,
  clearAuth,
  isAuthenticated,
  fillAuthFormInput,
} from "../helpers/auth.helper";
import { TEST_USERS } from "../helpers/data.helper";

test.describe("Authentication E2E Tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await clearAuth(page);
  });

  test("cancelled OAuth returns to sign-in through the account shell", async ({ page }) => {
    await page.goto("/auth/google/callback?error=access_denied");
    const shell = page.locator('[data-auth-screen="callback"] .edu-auth');
    await expect(shell.getByRole("alert")).toHaveText(/取消授權|cancelled/i);
    const back = shell.locator('a[href="/login"]');
    await expect(back).toHaveCount(1);
    await back.click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test.describe("Registration", () => {
    test("should register a new user successfully", async ({ page }) => {
      const timestamp = Date.now();
      const newUser = {
        email: `testuser${timestamp}@example.com`,
        password: "TestPass123!",
      };

      await page.goto("/register");
      await expect(page).toHaveURL(/\/register/);
      await expect(page.getByTestId("auth-register-form")).toBeVisible();

      await fillAuthFormInput(page, "auth-register-email", newUser.email);
      await page.getByTestId("auth-register-submit").click();
      await fillAuthFormInput(page, "auth-register-password", newUser.password);
      await page.getByTestId("auth-register-submit").click();

      await expect(page).toHaveURL(/\/onboarding/);
      const response = await page.request.get("/api/v1/users/me");
      expect(response.ok()).toBe(true);
      const body = await response.json();
      expect((body.data ?? body).email).toBe(newUser.email);
    });

    test("should reject a short password", async ({ page }) => {
      await page.goto("/register");

      await fillAuthFormInput(page, "auth-register-email", "test@example.com");
      await page.getByTestId("auth-register-submit").click();
      await fillAuthFormInput(page, "auth-register-password", "short");
      await page.getByTestId("auth-register-submit").click();

      await expect(page.getByTestId("auth-register-password")).toHaveAttribute(
        "aria-invalid",
        "true",
        { timeout: 5000 },
      );
      await expect(page).toHaveURL(/\/register/);
    });

    test("should show error when email already exists", async ({ page }) => {
      await page.goto("/register");

      await fillAuthFormInput(page, "auth-register-email", TEST_USERS.student.email);
      await page.getByTestId("auth-register-submit").click();
      await fillAuthFormInput(page, "auth-register-password", "Password123!");
      await page.getByTestId("auth-register-submit").click();
      await expect(page.getByTestId("auth-form-error")).toBeVisible();
      await expect(page).toHaveURL(/\/register/);
      expect((await page.request.get("/api/v1/users/me")).status()).toBe(401);
    });
  });

  test.describe("Login", () => {
    test("should login as student successfully", async ({ page }) => {
      await login(page, "student");
      await expect(page).not.toHaveURL(/\/login/);
      expect(await isAuthenticated(page)).toBe(true);
    });

    test("should login as teacher successfully", async ({ page }) => {
      await login(page, "teacher");
      await expect(page).not.toHaveURL(/\/login/);
      expect(await isAuthenticated(page)).toBe(true);
    });

    test("should login as admin successfully", async ({ page }) => {
      await login(page, "admin");
      await expect(page).not.toHaveURL(/\/login/);
      expect(await isAuthenticated(page)).toBe(true);
    });

    test("should show error with invalid credentials", async ({ page }) => {
      await page.goto("/login");
      await fillAuthFormInput(page, "auth-login-email", "nonexistent@example.com");
      await page.getByTestId("auth-login-submit").click();
      await fillAuthFormInput(page, "auth-login-password", "wrongpassword");
      await page.getByTestId("auth-login-submit").click();

      await expect(page.getByTestId("auth-form-error")).toBeVisible({
        timeout: 5000,
      });
      await expect(page).toHaveURL(/\/login/);
    });

    test("should show error with wrong password for existing user", async ({
      page,
    }) => {
      await page.goto("/login");
      await fillAuthFormInput(page, "auth-login-email", TEST_USERS.student.email);
      await page.getByTestId("auth-login-submit").click();
      await fillAuthFormInput(page, "auth-login-password", "wrongpassword123");
      await page.getByTestId("auth-login-submit").click();

      await expect(page.getByTestId("auth-form-error")).toBeVisible({
        timeout: 5000,
      });
      await expect(page).toHaveURL(/\/login/);
    });

    test("should show error with empty fields", async ({ page }) => {
      await page.goto("/login");
      await page.getByTestId("auth-login-submit").click();
      await expect(page).toHaveURL(/\/login/);
    });
  });

  test.describe("Logout", () => {
    test("should logout successfully", async ({ page }) => {
      await loginViaAPI(page, "teacher");
      await expect(page).not.toHaveURL(/\/login/);
      await page.goto("/classrooms");

      await logout(page);

      await expect(page).toHaveURL(/\/$|\/login/);
      expect(await isAuthenticated(page)).toBe(false);
    });
  });

  test.describe("Session Management", () => {
    test("should protect unauthorized access to classrooms", async ({
      page,
    }) => {
      await page.goto("/classrooms");
      await page.waitForURL(/\/$|\/login/, { timeout: 5000 });
      await expect(page).toHaveURL(/\/$|\/login/);
    });

    test("should maintain session after page reload", async ({ page }) => {
      await login(page, "student");
      await expect(page).not.toHaveURL(/\/login/);
      await page.reload();
      await expect(page).not.toHaveURL(/\/login/);
      expect(await isAuthenticated(page)).toBe(true);
    });

    test("should return the authenticated student identity after login", async ({ page }) => {
      await login(page, "student");
      const response = await page.request.get("/api/v1/users/me");
      expect(response.ok()).toBe(true);
      const body = await response.json();
      expect((body.data ?? body).email).toBe(TEST_USERS.student.email);
    });

    test("should clear authentication cookies after logout", async ({
      page,
    }) => {
      await loginViaAPI(page, "teacher");
      await expect(page).not.toHaveURL(/\/login/);
      await page.goto("/classrooms");

      await logout(page);

      const cookieNames = (await page.context().cookies()).map(({ name }) => name);
      expect(cookieNames).not.toContain("access_token");
      expect(cookieNames).not.toContain("refresh_token");
    });
  });

  test.describe("Onboarding Flow", () => {
    test("new user should see onboarding and complete it", async ({
      page,
    }) => {
      const timestamp = Date.now();
      const newUser = {
        email: `onboard${timestamp}@example.com`,
        displayName: `onboard${timestamp}`,
        password: "TestPass123!",
      };

      // Register through the browser so cookies are set in page context
      await page.goto("/register");
      await fillAuthFormInput(page, "auth-register-email", newUser.email);
      await page.getByTestId("auth-register-submit").click();
      await fillAuthFormInput(page, "auth-register-password", newUser.password);

      await page.getByTestId("auth-register-submit").click();

      await expect(page).toHaveURL(/\/onboarding/);

      const nameInput = page.locator("#onboarding-display-name");
      await nameInput.waitFor({ state: "visible", timeout: 10000 });
      await nameInput.fill(newUser.displayName);

      await page.getByRole("button", { name: /開始使用/i }).click();

      await expect(page).toHaveURL(/\/classrooms(?:[/?#]|$)/);
      const response = await page.request.get("/api/v1/users/me");
      expect(response.ok()).toBe(true);
      const body = await response.json();
      const user = body.data ?? body;
      expect(user.profile.display_name).toBe(newUser.displayName);
      expect(user.onboarding_completed_at).toBeTruthy();
      await page.reload();
      await expect(page).toHaveURL(/\/classrooms(?:[/?#]|$)/);
      await expect(page.getByTestId("user-menu-toggle-btn")).toBeVisible();
    });

    test("unauthenticated user accessing protected route should go to login, not onboarding", async ({
      page,
    }) => {
      await page.goto("/classrooms");
      await page.waitForURL(/\/$|\/login/, { timeout: 10000 });
      await expect(page).not.toHaveURL(/\/onboarding/);
    });
  });

  test.describe("Navigation", () => {
    test("should navigate from login to register page", async ({ page }) => {
      await page.goto("/login");
      await expect(page).toHaveURL(/\/login/);
      await page.getByTestId("auth-login-nav-register").click();
      await expect(page).toHaveURL(/\/register/);
    });

    test("should navigate from register to login page", async ({ page }) => {
      await page.goto("/register");
      await expect(page).toHaveURL(/\/register/);
      await page.getByTestId("auth-register-nav-login").click();
      await expect(page).toHaveURL(/\/login/);
    });
  });
});
