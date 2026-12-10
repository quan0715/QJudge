import { act, render, screen } from "@testing-library/react";
import { useContext } from "react";
import { expect, it } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import ContestContext, { type ContestContextType } from "../../contexts/ContestValueContext";
import { EXAM_PREVIEW_DRAFT, ExamPreviewDraftBridge } from "./ExamPreviewDraftBridge";

function Name() {
  const value = useContext(ContestContext);
  return <p>{value?.contest?.name}／{String(value?.contest?.scoreboardVisibleDuringContest)}</p>;
}

const base = { contest: { id: "e", name: "期中考", scoreboardVisibleDuringContest: false } as ContestDetail } as ContestContextType;

const mount = () => render(
  <ContestContext.Provider value={base}>
    <ExamPreviewDraftBridge><Name /></ExamPreviewDraftBridge>
  </ContestContext.Provider>,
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
