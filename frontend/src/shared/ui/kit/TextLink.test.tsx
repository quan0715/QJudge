import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ListRow } from "./ListRow";
import { TextLink } from "./TextLink";

it("is a button that runs its click", () => {
  const onClick = vi.fn();
  render(<TextLink onClick={onClick} icon={<span data-testid="arrow" />}>前往簽到</TextLink>);
  const link = screen.getByRole("button", { name: "前往簽到" });
  expect(link).toHaveAttribute("type", "button");
  expect(screen.getByTestId("arrow")).toBeInTheDocument();
  fireEvent.click(link);
  expect(onClick).toHaveBeenCalledTimes(1);
});

it("labels a whole-row target without a control of its own", () => {
  const onOpen = vi.fn();
  render(<ListRow month="12月" day="14" title="期中考" onOpen={onOpen} trailing={<TextLink as="span">進入考試</TextLink>} />);
  expect(screen.getByRole("button", { name: /12月.*14.*期中考.*進入考試/ })).toHaveAttribute("data-hover-scope");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(screen.getByText("進入考試"));
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("marks a row with its own trailing control as the hover scope", () => {
  render(<ListRow month="12月" day="14" title="期中考" onOpen={() => undefined} trailingInteractive
    trailing={<TextLink>進入考試</TextLink>} />);
  expect(screen.getByRole("button", { name: "進入考試" }).closest("[data-hover-scope]")).not.toBeNull();
});
