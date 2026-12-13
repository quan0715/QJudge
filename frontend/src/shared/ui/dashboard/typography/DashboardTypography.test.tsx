import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  PageTitle,
  SectionTitle,
} from "./index";

describe("PageTitle", () => {
  it("defaults to h1", () => {
    render(<PageTitle>Hello</PageTitle>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hello");
  });

  it("respects as prop", () => {
    render(<PageTitle as="h2">Hello</PageTitle>);
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });
});

describe("SectionTitle", () => {
  it("defaults to h2", () => {
    render(<SectionTitle>Section</SectionTitle>);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Section");
  });

  it("respects as prop", () => {
    render(<SectionTitle as="h3">S</SectionTitle>);
    expect(screen.getByRole("heading", { level: 3 })).toBeInTheDocument();
  });
});
