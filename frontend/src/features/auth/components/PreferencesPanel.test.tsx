import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageProvider";
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { __resetUserPreferencesCacheForTests } from "@/features/auth/hooks/useUserPreferences";
import { PreferencesPanel } from "./PreferencesPanel";

const changeLanguage = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, defaultOrOptions?: unknown) =>
      typeof defaultOrOptions === "string" ? defaultOrOptions : key,
    i18n: { language: "zh-TW", changeLanguage },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, setUser: vi.fn() }),
}));

vi.mock("@/infrastructure/api/repositories/user.repository", () => ({
  getPreferences: vi.fn(),
  updatePreferences: vi.fn(),
  uploadAvatar: vi.fn(),
}));

const ContentLanguageProbe = () => {
  const { contentLanguage } = useContentLanguage();
  return <output data-testid="content-language">{contentLanguage}</output>;
};

const renderPanel = () =>
  render(
    <ThemeProvider>
      <ContentLanguageProvider>
        <PreferencesPanel />
        <ContentLanguageProbe />
      </ContentLanguageProvider>
    </ThemeProvider>,
  );

describe("PreferencesPanel", () => {
  beforeEach(() => {
    changeLanguage.mockClear();
    localStorage.clear();
    __resetUserPreferencesCacheForTests();
  });

  it("switches the interface language immediately", async () => {
    renderPanel();

    fireEvent.change(screen.getByRole("combobox", { name: "語言" }), { target: { value: "en" } });

    await waitFor(() => expect(screen.getByTestId("content-language")).toHaveTextContent("en"));
    expect(changeLanguage).toHaveBeenCalledWith("en");
  });

  it("applies the chosen theme to the document without a reload", async () => {
    renderPanel();

    expect(screen.getByRole("radio", { name: "theme.system" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "theme.dark" }));
    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-theme", "dark"));

    fireEvent.click(screen.getByRole("radio", { name: "theme.light" }));
    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-theme", "light"));
  });
});
