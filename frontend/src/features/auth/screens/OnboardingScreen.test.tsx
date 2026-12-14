import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import OnboardingScreen from "./OnboardingScreen";

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: vi.fn(() => ({
    user: {
      id: 1,
      username: "testuser",
      email: "test@test.com",
      role: "student",
      profile: { display_name: "", preferred_language: "zh-TW", preferred_theme: "system" },
    },
    setUser: vi.fn(),
    loading: false,
    checkUser: vi.fn(),
    logout: vi.fn(),
  })),
}));

vi.mock("@/features/auth/contexts/AuthLayoutContext", () => ({
  useAuthLayoutMetadata: vi.fn(),
}));

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: vi.fn(() => ({
    theme: "g100",
    preference: "system",
    setPreference: vi.fn(),
  })),
}));

vi.mock("@/shared/contexts/ContentLanguageContext", () => ({
  useContentLanguage: vi.fn(() => ({
    contentLanguage: "zh-TW",
    setContentLanguage: vi.fn(),
  })),
}));

const mockUpdatePreferences = vi.fn();
vi.mock("@/infrastructure/api/repositories/user.repository", () => ({
  updatePreferences: (...args: any[]) => mockUpdatePreferences(...args),
}));

vi.mock("@/features/auth/utils/onboarding", () => ({
  getAuthedLandingPath: vi.fn(() => "/classrooms"),
}));

import { useAuth } from "@/features/auth/contexts/AuthContext";

function renderOnboarding() {
  return render(
    <MemoryRouter initialEntries={["/onboarding"]}>
      <OnboardingScreen />
    </MemoryRouter>
  );
}

describe("OnboardingScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should send onboarding_completed_at when form is submitted", async () => {
    mockUpdatePreferences.mockResolvedValue({
      meta: {},
      data: {
        preferences: { preferred_language: "zh-TW", preferred_theme: "system" },
        profile: { display_name: "TestUser", avatar_url: null },
        onboarding_completed_at: "2026-04-07T00:00:00Z",
      },
    });

    renderOnboarding();

    const nameInput = screen.getByLabelText("顯示名稱");
    fireEvent.change(nameInput, { target: { value: "TestUser" } });

    const submitBtn = screen.getByRole("button", { name: /開始使用/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockUpdatePreferences).toHaveBeenCalledTimes(1);
      const payload = mockUpdatePreferences.mock.calls[0][0];
      expect(payload).toHaveProperty("onboarding_completed_at");
      expect(payload.profile).toEqual({display_name:"TestUser"});
      expect(payload.preferences.preferred_language).toBe("zh-TW");
    });
  });

  it("saves a chosen avatar together with the display name", async () => {
    mockUpdatePreferences.mockRejectedValueOnce(new Error("test"));
    renderOnboarding();
    const dog = screen.getByRole("button", {name:"dog"});
    expect(dog.querySelector('svg[data-character="dog"]')).toBeInTheDocument();
    fireEvent.click(dog);
    expect(dog).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("顯示名稱"), {target:{value:"Ada"}});
    fireEvent.click(screen.getByRole("button", {name:"開始使用"}));
    await screen.findByText("test");
    expect(mockUpdatePreferences.mock.calls[0][0].profile).toEqual({
      display_name:"Ada", avatar_url:window.location.origin+"/avatars/dog.svg"
    });
  });

  it("should display validation error from backend", async () => {
    mockUpdatePreferences.mockRejectedValue({
      response: {
        data: {
          error: {
            message: "偏好設定驗證失敗",
          },
        },
      },
    });

    renderOnboarding();

    const nameInput = screen.getByLabelText("顯示名稱");
    fireEvent.change(nameInput, { target: { value: "TestUser" } });

    const submitBtn = screen.getByRole("button", { name: /開始使用/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/設定失敗/)).toBeInTheDocument();
    });
  });

  it("should not submit when user is null", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      setUser: vi.fn(),
      loading: false,
      checkUser: vi.fn(),
      logout: vi.fn(),
    });

    renderOnboarding();

    const submitBtn = screen.getByRole("button", { name: /開始使用/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockUpdatePreferences).not.toHaveBeenCalled();
    });
  });
});
