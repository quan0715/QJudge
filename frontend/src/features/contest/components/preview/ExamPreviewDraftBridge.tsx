import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { useLocation, useNavigate } from "react-router-dom";
import ContestContext from "../../contexts/ContestValueContext";

/** Message the teacher's settings page sends a framed exam preview: unsaved settings to show over the saved exam. */
export const EXAM_PREVIEW_DRAFT = "qjudge:exam-preview-draft";
/** Message a framed exam preview sends its parent once it can take a draft. */
export const EXAM_PREVIEW_READY = "qjudge:exam-preview-ready";
/** Message a framed exam preview sends its parent on every page it moves to. */
export const EXAM_PREVIEW_LOCATION = "qjudge:exam-preview-location";
/** Message the parent sends to move a framed exam preview to another of its pages. */
export const EXAM_PREVIEW_NAVIGATE = "qjudge:exam-preview-navigate";

/** Only the exam preview's own pages, as same-site paths. */
const PREVIEW_PATH = /^\/classrooms\/[^/?#]+\/contest\/[^/?#]+\/exam-preview(\/[a-z]+)?(\?[\w=&-]*)?$/;

const TEXT_FIELDS = ["name", "description", "rules", "startTime", "endTime", "attendancePhotoPolicy"] as const;
const FLAG_FIELDS = [
  "attendanceCheckEnabled", "cheatDetectionEnabled", "webcamRequired", "allowMultipleJoins",
  "scoreboardVisibleDuringContest", "expandQuestionNumbers",
] as const;

/** Keeps only the settings a draft may change, each with its own type. */
function readDraft(value: unknown): Partial<ContestDetail> | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const draft: Record<string, unknown> = {};
  for (const field of TEXT_FIELDS) if (typeof source[field] === "string") draft[field] = source[field];
  for (const field of FLAG_FIELDS) if (typeof source[field] === "boolean") draft[field] = source[field];
  return Object.keys(draft).length > 0 ? (draft as Partial<ContestDetail>) : null;
}

/** Inside a framed exam preview: shows the parent page's unsaved settings over the saved exam, says which page it is on, and goes where the parent asks. */
export function ExamPreviewDraftBridge({ children }: { children: ReactNode }) {
  const value = useContext(ContestContext);
  const [draft, setDraft] = useState<Partial<ContestDetail> | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const path = location.pathname + location.search;

  useEffect(() => {
    if (window.parent !== window) window.parent.postMessage({ type: EXAM_PREVIEW_LOCATION, path }, window.location.origin);
  }, [path]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      if (event.data?.type === EXAM_PREVIEW_NAVIGATE) {
        if (typeof event.data.path === "string" && PREVIEW_PATH.test(event.data.path)) navigate(event.data.path);
        return;
      }
      if (event.data?.type !== EXAM_PREVIEW_DRAFT) return;
      const next = readDraft(event.data.draft);
      if (next) setDraft(next);
    };
    window.addEventListener("message", receive);
    if (window.parent !== window) window.parent.postMessage({ type: EXAM_PREVIEW_READY }, window.location.origin);
    return () => window.removeEventListener("message", receive);
  }, [navigate]);

  const merged = useMemo(
    () => (value && value.contest && draft ? { ...value, contest: { ...value.contest, ...draft } } : value),
    [value, draft],
  );
  if (!merged) return <>{children}</>;
  return <ContestContext.Provider value={merged}>{children}</ContestContext.Provider>;
}
