import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  disconnectApp,
  getConnectedApps,
} from "@/infrastructure/api/repositories/user.repository";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { ConnectedApps } from "./ConnectedApps";

const showToast = vi.fn();
vi.mock("@/shared/contexts", () => ({ useToast: () => ({ showToast }) }));
vi.mock("@/infrastructure/api/repositories/user.repository", () => ({
  getConnectedApps: vi.fn(),
  disconnectApp: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name: string }) => (values ? `${key} ${values.name}` : key),
    i18n: { language: "en" },
  }),
}));

const app = (id: number, name: string) => ({
  id, name, hosts: [`${name}.test`], lastActiveAt: "2026-12-20T00:00:00Z",
});

describe("ConnectedApps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getConnectedApps).mockResolvedValue([app(1, "claude"), app(2, "cursor")]);
  });

  it("removes only the app that was disconnected", async () => {
    vi.mocked(disconnectApp).mockResolvedValue(undefined);
    render(<ConnectedApps />, { wrapper: ThemeProvider });
    fireEvent.click(await screen.findByRole("button", { name: "profile.disconnectApp claude" }));

    await waitFor(() => expect(screen.queryByText("claude")).toBeNull());
    expect(disconnectApp).toHaveBeenCalledWith(1);
    expect(screen.getByText("cursor")).toBeInTheDocument();
  });

  it("keeps the app and reports a failed disconnect", async () => {
    vi.mocked(disconnectApp).mockRejectedValue(new Error("offline"));
    render(<ConnectedApps />, { wrapper: ThemeProvider });
    fireEvent.click(await screen.findByRole("button", { name: "profile.disconnectApp claude" }));

    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error" })));
    expect(screen.getByText("claude")).toBeInTheDocument();
  });

  it("shows nothing without apps but reports a failed load", async () => {
    vi.mocked(getConnectedApps).mockResolvedValueOnce([]);
    const { unmount } = render(<ConnectedApps />, { wrapper: ThemeProvider });
    await waitFor(() => expect(getConnectedApps).toHaveBeenCalled());
    expect(screen.queryByText("profile.connectedApps")).toBeNull();
    unmount();

    vi.mocked(getConnectedApps).mockRejectedValueOnce(new Error("offline"));
    render(<ConnectedApps />, { wrapper: ThemeProvider });
    expect(await screen.findByText("profile.connectedAppsFailed")).toBeInTheDocument();
  });
});
