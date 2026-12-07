import { render, screen } from "@testing-library/react";
import { Locked } from "@carbon/icons-react";
import { expect, it } from "vitest";
import { StatusIndicator } from "./StatusIndicator";

const toneOf = (text: string) => screen.getByText(text).closest("[data-status-tone]");

it("puts a coloured icon beside the label, neutral by default", () => {
  render(<><StatusIndicator tone="warning">待回覆申訴</StatusIndicator><StatusIndicator>未批改</StatusIndicator></>);
  expect(toneOf("待回覆申訴")).toHaveAttribute("data-status-tone", "warning");
  expect(toneOf("待回覆申訴")?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(toneOf("未批改")).toHaveAttribute("data-status-tone", "neutral");
});

it("takes a more specific icon when the state has one", () => {
  render(<StatusIndicator tone="danger" icon={Locked}>已鎖定</StatusIndicator>);
  expect(toneOf("已鎖定")?.querySelector("svg")).toBeInTheDocument();
});

it("can show the icon alone, named by its label", () => {
  render(<StatusIndicator tone="success" iconOnly>滿分</StatusIndicator>);
  expect(screen.getByRole("img", { name: "滿分" })).toHaveAttribute("data-status-tone", "success");
  expect(screen.queryByText("滿分")).toBeNull();
});
