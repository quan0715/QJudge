import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CampusSsoScreen from "./CampusSsoScreen";
import LoginScreen from "./LoginScreen";
import RegisterScreen from "./RegisterScreen";

const mockGetAuthOptions = vi.fn();
const mockGetOAuthUrl = vi.fn();
const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock("@/infrastructure/api/repositories/auth.repository", () => ({
  getAuthOptions: (...args: any[]) => mockGetAuthOptions(...args),
  getOAuthUrl: (...args: any[]) => mockGetOAuthUrl(...args),
  login: (...args: any[]) => mockLogin(...args),
  register: (...args: any[]) => mockRegister(...args),
}));

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: vi.fn(() => ({
    theme: "white",
    preference: "light",
    setPreference: vi.fn(),
  })),
}));

vi.mock("@/shared/contexts/ContentLanguageContext", () => ({
  useContentLanguage: vi.fn(() => ({
    contentLanguage: "zh-TW",
    setContentLanguage: vi.fn(),
  })),
}));

const authOptions = {
  meta: {},
  data: {
    password_enabled: false,
    providers: [
      {
        key: "school-x",
        type: "oidc",
        category: "campus",
        display_name: "Test University",
        display_name_i18n_key: "auth.providers.schoolX",
        logo_url: "/auth-providers/test.svg",
      },
      {
        key: "github",
        type: "oauth2",
        category: "social",
        display_name: "GitHub",
        display_name_i18n_key: "auth.providers.github",
      },
      {
        key: "google",
        type: "oidc",
        category: "social",
        display_name: "Google",
        display_name_i18n_key: "auth.providers.google",
      },
    ],
  },
};

function renderWithRouter(node: ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

function renderCampusSsoRoute(initialPath: "/login/campus-sso" | "/register/campus-sso") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="/login/campus-sso"
          element={
            <>
              <CampusSsoScreen />
              <CurrentPath />
            </>
          }
        />
        <Route
          path="/register/campus-sso"
          element={
            <>
              <CampusSsoScreen />
              <CurrentPath />
            </>
          }
        />
        <Route path="/login" element={<CurrentPath />} />
        <Route path="/register" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  );
}

const CurrentPath = () => {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
};

describe("auth provider options", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthOptions.mockResolvedValue(authOptions);
    mockGetOAuthUrl.mockResolvedValue("#campus-sso");
  });

  it.each([true, false])("shows recovery only on the password step (mail enabled: %s)", async (enabled) => {
    mockGetAuthOptions.mockResolvedValue({ meta: {}, data: {
      ...authOptions.data, password_enabled: true, password_reset_enabled: enabled,
    } });
    renderWithRouter(<LoginScreen />);
    await screen.findByTestId("auth-login-form");
    const recovery = () => screen.queryByRole("link", { name: "auth.passwordReset.requestTitle" });
    const input = screen.getByTestId("auth-login-email");
    expect(recovery()).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "student" } });
    fireEvent.click(screen.getByTestId("auth-login-submit"));
    expect(recovery()).toHaveAttribute("href", "/forgot-password");
    fireEvent.change(input, { target: { value: "other" } });
    expect(recovery()).not.toBeInTheDocument();
  });

  it("shows a recoverable error instead of presenting password-only login when auth options fail", async () => {
    mockGetAuthOptions
      .mockRejectedValueOnce(new Error("auth options unavailable"))
      .mockResolvedValueOnce(authOptions);

    renderWithRouter(<LoginScreen />);

    expect(await screen.findByTestId("auth-options-load-error")).toBeInTheDocument();
    expect(screen.getByTestId("auth-options-retry")).toBeEnabled();
    expect(screen.queryByTestId("auth-login-form")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("auth-options-retry"));
    expect(await screen.findByText("GitHub")).toBeInTheDocument();
  });

  it("hides email/password login when disabled and renders dynamic social providers", async () => {
    renderWithRouter(<LoginScreen />);

    expect(await screen.findByText("GitHub")).toBeInTheDocument();
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByText("學校認證")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-login-email")).not.toBeInTheDocument();
  });

  it("shows pending auth options without prematurely exposing password login", () => {
    mockGetAuthOptions.mockReturnValue(new Promise(() => {}));

    renderWithRouter(<LoginScreen />);

    expect(screen.getByTestId("auth-provider-loading-row")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-login-form")).not.toBeInTheDocument();
  });

  it("requests a password only after continuing and clears it on identifier change", async () => {
    mockGetAuthOptions.mockResolvedValue({
      ...authOptions,
      data: {
        ...authOptions.data,
        password_enabled: true,
      },
    });

    renderWithRouter(<LoginScreen />);

    const input = await screen.findByTestId("auth-login-email");
    expect(screen.queryByTestId("auth-login-password")).toBeNull();
    fireEvent.change(input, { target: { value: "student" } });
    fireEvent.click(screen.getByTestId("auth-login-submit"));
    expect(mockLogin).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("auth-login-password"), { target: { value: "example" } });
    fireEvent.change(input, { target: { value: "teacher" } });
    expect(screen.queryByTestId("auth-login-password")).toBeNull();
    fireEvent.click(screen.getByTestId("auth-login-submit"));
    expect(screen.getByTestId("auth-login-password")).toHaveValue("");
    mockLogin.mockResolvedValueOnce({ data: null });
    fireEvent.change(screen.getByTestId("auth-login-password"), { target: { value: "test" } });
    fireEvent.click(screen.getByTestId("auth-login-submit"));
    await screen.findByTestId("auth-form-error");
    expect(mockLogin).toHaveBeenCalledWith({ identifier: "teacher", password: "test" });
  });

  it("registers with email and one password and clears the password on edits", async () => {
    mockGetAuthOptions.mockResolvedValue({ ...authOptions, data: { ...authOptions.data, password_enabled: true } });
    mockRegister.mockResolvedValueOnce({ data: null });
    renderWithRouter(<RegisterScreen />);
    const email = await screen.findByTestId("auth-register-email");
    const submit = screen.getByTestId("auth-register-submit");
    expect(screen.queryByTestId("auth-register-password")).toBeNull();
    fireEvent.change(email, { target: { value: "one@example.com" } });
    fireEvent.click(submit);
    expect(mockRegister).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("auth-register-password"), { target: { value: "first-pass" } });
    fireEvent.change(email, { target: { value: "two@example.com" } });
    expect(screen.queryByTestId("auth-register-password")).toBeNull();
    fireEvent.click(submit);
    const password = screen.getByTestId("auth-register-password");
    expect(password).toHaveValue("");
    fireEvent.change(password, { target: { value: "second-pass" } });
    fireEvent.click(submit);
    await screen.findByTestId("auth-form-error");
    expect(mockRegister).toHaveBeenCalledWith({ email: "two@example.com", password: "second-pass" });
  });

  it("renders SSO registration providers when email/password registration is disabled", async () => {
    renderWithRouter(<RegisterScreen />);

    expect(await screen.findByText("學校認證")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-register-email")).not.toBeInTheDocument();
  });

  it("opens campus selection from registration with email registration enabled", async () => {
    mockGetAuthOptions.mockResolvedValue({
      ...authOptions,
      data: {
        ...authOptions.data,
        password_enabled: true,
      },
    });

    renderWithRouter(
      <>
        <RegisterScreen />
        <CurrentPath />
      </>,
    );

    expect(await screen.findByText("GitHub")).toBeInTheDocument();
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByText("學校認證")).toBeInTheDocument();
    expect(screen.queryByText("Test University")).not.toBeInTheDocument();

    expect(screen.getByTestId("auth-register-form")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "學校認證" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/register/campus-sso");
  });

  it("renders only campus providers on the campus SSO screen", async () => {
    renderCampusSsoRoute("/login/campus-sso");

    expect(await screen.findByText("Test University")).toBeInTheDocument();
    expect(screen.queryByText("GitHub")).not.toBeInTheDocument();
    expect(screen.getByTestId("auth-campus-sso-back")).toHaveTextContent("返回登入");
    expect(screen.getByTestId("auth-campus-sso-submit")).toBeDisabled();
  });

  it("requires selecting a campus provider before verification", async () => {
    renderCampusSsoRoute("/login/campus-sso");

    const provider = await screen.findByRole("button", { name: /Test University/ });
    const submit = screen.getByTestId("auth-campus-sso-submit");

    expect(submit).toBeDisabled();

    fireEvent.click(provider);
    expect(provider).toHaveAttribute("aria-pressed", "true");
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    await waitFor(() => expect(mockGetOAuthUrl).toHaveBeenCalledWith("school-x"));
  });

  it("returns to the originating registration screen from campus SSO", async () => {
    renderCampusSsoRoute("/register/campus-sso");

    expect(await screen.findByText("Test University")).toBeInTheDocument();
    expect(screen.getByTestId("auth-campus-sso-back")).toHaveTextContent("返回建立帳號");

    fireEvent.click(screen.getByTestId("auth-campus-sso-back"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/register");
  });

  it("shows the same campus providers on registration SSO", async () => {
    mockGetAuthOptions.mockResolvedValue({
      ...authOptions,
      data: {
        ...authOptions.data,
        providers: [
          ...authOptions.data.providers,
          {
            key: "school-y",
            type: "oidc",
            category: "campus",
            display_name: "Second University",
            display_name_i18n_key: "auth.providers.school-y",
            logo_url: "",
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={["/register/campus-sso"]}>
        <CampusSsoScreen />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Test University")).toBeInTheDocument();
    expect(screen.getByText("Second University")).toBeInTheDocument();
  });
});
