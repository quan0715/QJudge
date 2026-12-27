import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import MarkdownRenderer from "./MarkdownRenderer";

const mermaidMocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(async () => ({
    svg: '<svg data-testid="mock-mermaid-svg" viewBox="0 0 100 40"></svg>',
  })),
}));

vi.mock("mermaid", () => ({
  default: mermaidMocks,
}));

describe("MarkdownRenderer", () => {
  beforeEach(() => {
    mermaidMocks.initialize.mockClear();
    mermaidMocks.render.mockClear();
  });

  it("keeps mermaid fences as code unless diagram rendering is enabled", () => {
    render(
      <MarkdownRenderer>
        {"```mermaid\nflowchart LR\n  A --> B\n```"}
      </MarkdownRenderer>,
    );

    expect(screen.getByText(/flowchart LR/)).toBeInTheDocument();
    expect(mermaidMocks.render).not.toHaveBeenCalled();
  });

  it("renders mermaid fences as diagrams when enabled", async () => {
    render(
      <MarkdownRenderer enableMermaid>
        {"```mermaid\nflowchart LR\n  A --> B\n```"}
      </MarkdownRenderer>,
    );

    await waitFor(() => {
      expect(mermaidMocks.render).toHaveBeenCalledWith(
        expect.stringMatching(/^mermaid-/),
        "flowchart LR\n  A --> B",
      );
    });

    expect(await screen.findByTestId("mermaid-diagram")).toBeInTheDocument();
    expect(screen.getByTestId("mock-mermaid-svg")).toBeInTheDocument();
  });
});

it("collapses highlighted code without truncating the clipboard value", async () => {
  const source = Array.from({ length: 20 }, (_, i) => `print(${i})`).join("\n");
  const writeText = vi.mocked(navigator.clipboard.writeText).mockResolvedValueOnce(undefined);
  const { container } = render(
    <MarkdownRenderer enableHighlight enableCopy>{["```python", source, "```"].join("\n")}</MarkdownRenderer>,
  );
  expect(container.querySelector("pre code")?.textContent).toBe(source.split("\n").slice(0, 15).join("\n"));
  await waitFor(() => expect(container.querySelector("pre code span")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "複製程式碼" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(source));
  fireEvent.click(screen.getByRole("button", { name: /展開更多/ }));
  expect(container.querySelector("pre code")?.textContent).toBe(source);
});

it("names the Markdown table and hides copying by default", () => {
  render(<MarkdownRenderer>{"| 語言 |\n| --- |\n| Python |\n\n```\nx\n```"}</MarkdownRenderer>);
  expect(screen.getByRole("table", { name: "資料表格" })).toHaveTextContent("Python");
  expect(screen.queryByRole("button", { name: "複製程式碼" })).toBeNull();
});

it("typesets inline and block math with the application KaTeX renderer", async () => {
  const { container } = render(
    <MarkdownRenderer enableMath>{"$x^2$\n\n$$\ny=3\n$$"}</MarkdownRenderer>,
  );
  await waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(2));
  expect(container.querySelectorAll(".katex-display")).toHaveLength(1);
});
