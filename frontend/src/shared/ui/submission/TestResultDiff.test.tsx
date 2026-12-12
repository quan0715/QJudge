import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { TestResultDiff } from "./TestResultDiff";

it("keeps original line numbers and marks only the changed span", () => {
  const { container } = render(<TestResultDiff expected={"same\n1 234 5"} actual={"same\n1 264 5"} />);
  expect(screen.queryByText("same")).toBeNull();
  expect(screen.getByText("2")).toBeVisible();
  expect([...container.querySelectorAll("mark")].map(mark => mark.textContent)).toEqual(["3", "6"]);
});

it("finds mismatches beyond the first hundred lines and preserves trailing spaces", () => {
  const prefix = "match\n".repeat(100);
  render(<TestResultDiff expected={prefix + "abc"} actual={prefix + "abc "} />);
  expect(screen.getByText("101")).toBeVisible();
  expect(screen.getByText("·")).toBeVisible();
});
