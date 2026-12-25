import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PendingActionBanner } from "./PendingActionBanner";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const open = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/login${search}`]}>
      <PendingActionBanner />
    </MemoryRouter>,
  );

describe("PendingActionBanner", () => {
  afterEach(() => window.sessionStorage.clear());

  it("explains a sign-in that an authorization request asked for", () => {
    open(`?next=${encodeURIComponent("/o/authorize/?client_id=c")}`);
    expect(
      screen.getByText("auth.pendingAction.oauthTitle"),
    ).toBeInTheDocument();
  });

  it("shows nothing on an ordinary sign-in", () => {
    const { container } = open("");
    expect(container).toBeEmptyDOMElement();
  });

  it("ignores and does not keep a destination outside this site", () => {
    const { container } = open(
      `?next=${encodeURIComponent("https://evil.test/")}`,
    );
    expect(container).toBeEmptyDOMElement();
    expect(window.sessionStorage.getItem("qjudge.oauth_next")).toBeNull();
  });
});
