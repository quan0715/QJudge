import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StudentRailTools } from "./StudentRailTools";

const prefs = vi.hoisted(() => ({
  effectiveTheme: "light" as "light" | "dark",
  language: "zh-TW",
  updateTheme: vi.fn(),
  updateLanguage: vi.fn(),
}));
vi.mock("@/features/auth/hooks/useUserPreferences", () => ({ useUserPreferences: () => prefs }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 7, username: "s1120001" } }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));
vi.mock("@rc-component/qrcode", () => ({ QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} /> }));

const contest = (attendanceCheckEnabled = false) => ({ id: "c1", attendanceCheckEnabled }) as unknown as ContestDetail;

beforeEach(() => {
  vi.clearAllMocks();
  prefs.effectiveTheme = "light";
  prefs.language = "zh-TW";
});

describe("StudentRailTools", () => {
  it("switches the theme from the rail", () => {
    render(<StudentRailTools contest={contest()} onHelp={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "切換深色模式" }));
    expect(prefs.updateTheme).toHaveBeenCalledWith("dark");
  });

  it("offers light mode while the page is dark", () => {
    prefs.effectiveTheme = "dark";
    render(<StudentRailTools contest={contest()} onHelp={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "切換淺色模式" }));
    expect(prefs.updateTheme).toHaveBeenCalledWith("light");
  });

  it("picks the language from a menu", async () => {
    render(<StudentRailTools contest={contest()} onHelp={vi.fn()} />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "語言" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: /English/ }));
    expect(prefs.updateLanguage).toHaveBeenCalledWith("en");
  });

  it("starts the interface help", () => {
    const onHelp = vi.fn();
    render(<StudentRailTools contest={contest()} onHelp={onHelp} />);
    fireEvent.click(screen.getByRole("button", { name: "介面說明" }));
    expect(onHelp).toHaveBeenCalled();
  });

  it("shows the attendance QR only when check-in is on", () => {
    const { rerender } = render(<StudentRailTools contest={contest(false)} onHelp={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "我的 QR" })).toBeNull();
    rerender(<StudentRailTools contest={contest(true)} onHelp={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "我的 QR" }));
    expect(screen.getByTestId("qr")).toBeInTheDocument();
  });
});
