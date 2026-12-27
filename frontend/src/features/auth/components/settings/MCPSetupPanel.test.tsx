import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { MCPSetupPanel } from "./MCPSetupPanel";

describe("MCPSetupPanel", () => {
  it("shows the MCP endpoint on the current site origin", () => {
    render(<MCPSetupPanel />, { wrapper: ThemeProvider });

    expect(
      screen.getAllByText((content) => content.includes(`${window.location.origin}/mcp`)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText((content) => content.includes("mcp.q-judge.com"))).toBeNull();
  });

  it("switches between setup instructions without showing another client's command", () => {
    render(<MCPSetupPanel />, { wrapper: ThemeProvider });
    const [, claude, cursor, codex] = screen.getAllByRole("tab");
    fireEvent.click(claude);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("claude mcp add");
    fireEvent.click(cursor);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("mcpServers");
    fireEvent.click(codex);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("codex mcp add");
    expect(screen.getByRole("tabpanel")).not.toHaveTextContent("claude mcp add");
  });
});
