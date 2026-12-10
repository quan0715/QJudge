import { act, render, screen } from "@testing-library/react";
import { useContext } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import ContestContext, { type ContestContextType } from "../../contexts/ContestValueContext";
import { EXAM_PREVIEW_DRAFT, EXAM_PREVIEW_LOCATION, EXAM_PREVIEW_NAVIGATE, ExamPreviewDraftBridge } from "./ExamPreviewDraftBridge";

function Name() {
  const value = useContext(ContestContext);
  return <p>{value?.contest?.name}／{String(value?.contest?.scoreboardVisibleDuringContest)}</p>;
}

const base = { contest: { id: "e", name: "期中考", scoreboardVisibleDuringContest: false } as ContestDetail } as ContestContextType;

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

const start = "/classrooms/c/contest/e/exam-preview";
const mount = () => render(
  <MemoryRouter initialEntries={[start]}>
    <ContestContext.Provider value={base}>
      <ExamPreviewDraftBridge><Name /><Where /></ExamPreviewDraftBridge>
    </ContestContext.Provider>
  </MemoryRouter>,
);

const send = (data: unknown, origin = window.location.origin) =>
  act(() => { window.dispatchEvent(new MessageEvent("message", { data, origin, source: window })); });

it("shows the saved exam until a draft arrives, then the draft over it", () => {
  mount();
  expect(screen.getByText("期中考／false")).toBeInTheDocument();
  send({ type: EXAM_PREVIEW_DRAFT, draft: { name: "期末考", scoreboardVisibleDuringContest: true } });
  expect(screen.getByText("期末考／true")).toBeInTheDocument();
});

it("ignores messages from other origins and of other kinds", () => {
  mount();
  send({ type: EXAM_PREVIEW_DRAFT, draft: { name: "惡意" } }, "https://evil.example");
  send({ type: "other", draft: { name: "其他" } });
  send({ type: EXAM_PREVIEW_DRAFT, draft: { id: "x", name: 3 } });
  expect(screen.getByText("期中考／false")).toBeInTheDocument();
});

it("goes to another preview page the parent names, and nowhere else", () => {
  mount();
  send({ type: EXAM_PREVIEW_NAVIGATE, path: "/classrooms/c/contest/e/admin/publish" });
  send({ type: EXAM_PREVIEW_NAVIGATE, path: "https://evil.example/exam-preview" });
  expect(screen.getByTestId("where")).toHaveTextContent(start);
  send({ type: EXAM_PREVIEW_NAVIGATE, path: start + "/solve?page=questions" });
  expect(screen.getByTestId("where")).toHaveTextContent(start + "/solve?page=questions");
});

it("tells the parent which page it is on", () => {
  const parent = { postMessage: vi.fn() };
  const spy = vi.spyOn(window, "parent", "get").mockReturnValue(parent as unknown as Window);
  mount();
  expect(parent.postMessage).toHaveBeenCalledWith({ type: EXAM_PREVIEW_LOCATION, path: start }, window.location.origin);
  spy.mockRestore();
});
