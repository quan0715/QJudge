import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CopilotProvider } from "../react/CopilotProvider";
import { MemoryCopilotSessionLocation, MemoryCopilotTransport } from "../testing";
import { CopilotPanel } from "./CopilotPanel";

describe("CopilotPanel", () => {
  it.each([true, false])("respects showHistory=%s", (history) => {
    const transport = new MemoryCopilotTransport();
    render(
      <CopilotProvider
        transport={transport}
        sessionLocation={new MemoryCopilotSessionLocation()}
        enabled={false}
      >
        <CopilotPanel showHistory={history} />
      </CopilotProvider>,
    );
    expect(screen.queryAllByRole("navigation", { name: "Chat history" })).toHaveLength(
      history ? 1 : 0,
    );
  });
});
