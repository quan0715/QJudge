import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Disclosure } from "./Disclosure";

describe("Disclosure", () => {
  it("opens and closes its panel from the whole summary row", () => {
    render(
      <Disclosure label="第 1 題" panelLabel="第 1 題作答詳情" summary={<span>簡答題 4 / 4</span>}>
        <p>作答內容</p>
      </Disclosure>,
    );
    const toggle = screen.getByRole("button", { name: /第 1 題/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("簡答題 4 / 4");
    expect(screen.queryByRole("region", { name: "第 1 題作答詳情" })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "第 1 題作答詳情" })).toHaveTextContent("作答內容");

    fireEvent.click(toggle);
    expect(screen.queryByRole("region", { name: "第 1 題作答詳情" })).toBeNull();
  });

  it("is a plain row when there is nothing to open", () => {
    render(<Disclosure label="第 2 題" summary={<span>未作答</span>} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("未作答")).toBeInTheDocument();
  });

  it("can start open", () => {
    render(
      <Disclosure label="第 3 題" panelLabel="詳情" defaultOpen summary="x">
        <p>內容</p>
      </Disclosure>,
    );
    expect(screen.getByRole("region", { name: "詳情" })).toHaveTextContent("內容");
  });
});
