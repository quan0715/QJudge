import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AcrBadge } from "./AcrBadge";

it.each<[number, string]>([[0, "0"], [0.625, "62.5"], [100, "100"]])("keeps the pass rate %s visible with its ring and tooltip", (value, percent) => {
  render(<AcrBadge label="通過率" value={value} />);
  const title = `通過率: ${percent}%`;
  const metric = screen.getByTitle(title);
  expect(metric).toHaveTextContent(title);
  expect(metric.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
});
