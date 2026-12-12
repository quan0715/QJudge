import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  PageTitle,
  SectionTitle,
  TimeDisplay,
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

describe("TimeDisplay", () => {
  it("renders value", () => {
    render(<TimeDisplay value="01:23:45" />);
    expect(screen.getByText("01:23:45")).toBeInTheDocument();
  });

  it("renders optional label", () => {
    render(<TimeDisplay value="01:23:45" label="剩餘時間" />);
    expect(screen.getByText("剩餘時間")).toBeInTheDocument();
  });
});
