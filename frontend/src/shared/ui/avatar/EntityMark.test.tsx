import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { EntityMark } from "./EntityMark";

it("renders the same drawing for the same identity", () => {
  const first = render(<EntityMark name="資料結構" identity="a" />);
  const html = screen.getByRole("img", { name: "資料結構" }).innerHTML;
  first.unmount();
  render(<EntityMark name="資料結構" identity="a" />);
  expect(screen.getByRole("img", { name: "資料結構" }).innerHTML).toBe(html);
});

it("renders a different drawing or palette for different identities", () => {
  const view = render(<EntityMark name="x" identity="a" />);
  const a = screen.getByRole("img");
  const sigA = `${a.getAttribute("class")}|${a.innerHTML}`;
  view.rerender(<EntityMark name="x" identity="b" />);
  const b = screen.getByRole("img");
  expect(`${b.getAttribute("class")}|${b.innerHTML}`).not.toBe(sigA);
});

it("exposes the name as an accessible image", () => {
  render(<EntityMark name="資料結構" identity="a" size="xl" />);
  expect(screen.getByRole("img", { name: "資料結構" })).toBeInTheDocument();
});
