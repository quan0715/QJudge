import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Tag } from "./Tag";

it("exposes its tone", () => {
  render(<Tag tone="warning">待批改</Tag>);
  expect(screen.getByText("待批改")).toHaveAttribute("data-tone", "warning");
});
