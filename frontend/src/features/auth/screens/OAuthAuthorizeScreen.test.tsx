import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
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

  it("finishes the pending request so a later sign-in does not repeat it", () => {
    window.sessionStorage.setItem("qjudge.oauth_next", "/o/authorize/?client_id=c");
    open("http://localhost:3000/callback");
    expect(window.sessionStorage.getItem("qjudge.oauth_next")).toBeNull();
  });

  it("refuses an unusable address", () => {
    open("not a url");
    expect(screen.getByText("oauth.authorize.invalidRequest")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
