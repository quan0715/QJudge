import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ServerErrorScreen from "../screens/ServerErrorScreen";
import { ErrorPage } from "./ErrorPage";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));

function failure(retryPath?: string) {
  const state = { retryPath, message: "internal stack", statusCode: 503 };
  render(
    <MemoryRouter initialEntries={[{ pathname: "/error", state }]}>
      <Routes>
        <Route path="/error" element={<ServerErrorScreen />} />
        <Route path="/classrooms" element={<p>home</p>} />
        <Route path="/classrooms/1" element={<p>original</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("page recovery", () => {
  it.each([
    [0, "connection"], [401, "access"], [403, "access"], [404, "missing"],
    [422, "input"], [429, "wait"], [500, "service"], [504, "wait"], [undefined, "crash"],
  ])("groups %s with a single heading", (code, category) => {
    render(<ErrorPage code={code} />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("recovery." + category);
    if (code) expect(heading).toHaveTextContent(String(code));
  });

  it("returns to the original route without exposing server messages", () => {
    failure("/classrooms/1");
    expect(screen.queryByText("internal stack")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "recovery.retry" }));
    expect(screen.getByText("original")).toBeInTheDocument();
  });

  it.each([undefined, "/error", "//external.invalid", "https://external.invalid"])(
    "offers a working home action when the source is invalid (%s)", (path) => {
      failure(path);
      expect(screen.queryByRole("button", { name: "recovery.retry" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "recovery.home" }));
      expect(screen.getByText("home")).toBeInTheDocument();
    },
  );
});
