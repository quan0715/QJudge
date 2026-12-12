import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BlockHeader } from "./BlockHeader";

describe("BlockHeader", () => {
  it("renders title and description", () => {
    render(<BlockHeader title="Hello" description="desc" />);
    expect(screen.getByRole("heading", { name: "Hello" })).toBeInTheDocument();
    expect(screen.getByText("desc")).toBeInTheDocument();
  });

  it("renders actions slot", () => {
    render(
      <BlockHeader title="t" actions={<button data-testid="a">A</button>} />,
    );
    expect(screen.getByTestId("a")).toBeInTheDocument();
  });

  it("uses h1 when titleSize=page", () => {
    render(<BlockHeader title="X" titleSize="page" />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("uses h2 by default", () => {
    render(<BlockHeader title="X" />);
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });
});
