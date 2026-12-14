import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CopilotProvider } from "../react/CopilotProvider";
import { MemoryCopilotSessionLocation, MemoryCopilotTransport } from "../testing";
import { CopilotEmbedShell } from "./CopilotEmbedShell";
import { CopilotFullPageShell } from "./CopilotFullPageShell";

describe("Copilot shells", () => {
  it.each(["sidebar", "hidden"] as const)("supports %s history and embedded chat", (history) => {
    const transport = new MemoryCopilotTransport();
    render(
      <CopilotProvider transport={transport} sessionLocation={new MemoryCopilotSessionLocation()} enabled={false}>
        <CopilotFullPageShell history={history} />
        <CopilotEmbedShell showHeader={false} showHistory={false} />
      </CopilotProvider>,
    );
    expect(screen.getByTestId("copilot-full-page")).toHaveAttribute("data-history", history);
    expect(screen.queryAllByRole("navigation", { name: "Chat history" })).toHaveLength(
      history === "sidebar" ? 1 : 0,
    );
    expect(screen.getByTestId("copilot-embed")).toHaveAttribute("data-container-safe", "true");
  });
});
