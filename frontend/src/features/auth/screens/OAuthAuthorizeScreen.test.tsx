import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { httpClient } from "@/infrastructure/api/http.client";
import OAuthAuthorizeScreen from "./OAuthAuthorizeScreen";

vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/features/auth/contexts/AuthLayoutContext", () => ({ useAuthLayoutMetadata: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const open = (redirectUri: string) => {
  const query = new URLSearchParams({
    client_id: "c",
    client_name: "Claude",
    redirect_uri: redirectUri,
    response_type: "code",
    code_challenge: "x",
    code_challenge_method: "S256",
  });
  render(
    <MemoryRouter initialEntries={[`/oauth/authorize?${query}`]}>
      <OAuthAuthorizeScreen />
    </MemoryRouter>,
  );
};

describe("OAuthAuthorizeScreen", () => {
  it.each([
    ["https://claude.ai@evil.test/callback", "evil.test"],
    ["http://localhost:3000/callback", "localhost:3000"],
    ["cursor://anysphere.cursor/callback", "cursor://"],
  ])("shows where %s sends the authorization", (uri, destination) => {
    open(uri);
    expect(screen.getByText(destination)).toBeInTheDocument();
  });

  it("tells a student that MCP is for teaching staff and leaves only deny", async () => {
    vi.spyOn(httpClient, "post").mockResolvedValue(
      new Response(JSON.stringify({ error: "mcp_teaching_staff_only" }), { status: 403 }),
    );
    open("https://claude.ai/callback");
    fireEvent.click(screen.getByRole("button", { name: "oauth.authorize.allow" }));
    expect(await screen.findByText("oauth.authorize.teachingStaffOnly")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "oauth.authorize.allow" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "oauth.authorize.deny" })).toBeEnabled();
  });

  it("refuses an unusable address", () => {
    open("not a url");
    expect(screen.getByText("oauth.authorize.invalidRequest")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
