import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EntityMark } from "./EntityMark";
import { inferEntityIcon, resolveEntityIcon } from "./entityIcons";

const glyphOf = (name: string) => screen.getByRole("img", { name }).getAttribute("data-glyph");

describe("EntityMark", () => {
  it("draws the saved icon over what the name suggests", () => {
    render(<EntityMark name="資料結構" icon="trophy" />);
    expect(glyphOf("資料結構")).toBe("trophy");
  });

  it("falls back to the name, then the Q, when nothing is saved", () => {
    const view = render(<EntityMark name="Data Structures 2026" />);
    expect(glyphOf("Data Structures 2026")).toBe("structure");
    view.rerender(<EntityMark name="三年二班" icon="" />);
    expect(glyphOf("三年二班")).toBe("q");
  });

  it("renders a line icon without a filled tile", () => {
    render(<EntityMark name="程式設計" icon="code" />);
    expect(screen.getByRole("img")).toHaveAttribute("stroke", "currentColor");
    expect(screen.getByRole("img")).toHaveAttribute("fill", "none");
  });
});

describe("resolveEntityIcon", () => {
  it("shows a choice saved by the retired Carbon picker as its closest subject", () => {
    expect(resolveEntityIcon("chemistry", "")).toBe("science");
    expect(resolveEntityIcon("treeview", "")).toBe("structure");
  });

  it("ignores an unknown key without a matching name", () => {
    expect(resolveEntityIcon("basketball", "週三下午班")).toBe("q");
  });
});

describe("inferEntityIcon", () => {
  it.each([
    ["程式設計（一）", "code"],
    ["演算法設計", "algorithm"],
    ["Intro to C++", "code"],
    ["APCS 競程培訓", "trophy"],
    ["Machine Learning Lab", "ai"],
    ["データベース演習", "database"],
    ["운영체제", "chip"],
    ["線性代數", "math"],
  ])("reads %s as %s", (name, glyph) => {
    expect(inferEntityIcon(name)).toBe(glyph);
  });

  it("matches Latin words whole", () => {
    expect(inferEntityIcon("Email etiquette")).toBeNull();
    expect(inferEntityIcon("Maintenance")).toBeNull();
  });
});
