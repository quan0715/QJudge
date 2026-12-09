import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { QuestionEditorTabId } from "./questionEditorTabs";
import { useEditorTab } from "./useEditorTab";

function setup(search: string, available: QuestionEditorTabId[]) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[`/compose${search}`]}>{children}</MemoryRouter>
  );
  return renderHook(
    () => ({ tab: useEditorTab(available), location: useLocation() }),
    { wrapper },
  );
}

describe("useEditorTab", () => {
  it("defaults to content when edit_tab is absent", () => {
    const { result } = setup("", ["content", "grading"]);
    expect(result.current.tab[0]).toBe("content");
  });

  it("returns the requested tab when available", () => {
    const { result } = setup("?edit_tab=grading", ["content", "grading"]);
    expect(result.current.tab[0]).toBe("grading");
  });

  it("falls back to content without rewriting the param", () => {
    const { result } = setup("?edit_tab=settings", ["content", "grading"]);
    expect(result.current.tab[0]).toBe("content");
    expect(result.current.location.search).toContain("edit_tab=settings");
  });

  it("setTab writes edit_tab and keeps other params", () => {
    const { result } = setup("?edit_item=q1", ["content", "grading"]);
    act(() => result.current.tab[1]("grading"));
    expect(result.current.location.search).toContain("edit_item=q1");
    expect(result.current.location.search).toContain("edit_tab=grading");
    expect(result.current.tab[0]).toBe("grading");
  });
});
