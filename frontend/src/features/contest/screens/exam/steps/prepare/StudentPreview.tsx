import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { EXAM_PREVIEW_DRAFT, EXAM_PREVIEW_LOCATION, EXAM_PREVIEW_NAVIGATE, EXAM_PREVIEW_READY } from "@/features/contest/components/preview/ExamPreviewDraftBridge";
import { EXAM_PREVIEW_FRAME } from "@/features/contest/components/preview/previewFrame";
import { getExamPreviewPath, getExamPreviewPrecheckPath, getExamPreviewSolvePath } from "@/features/contest/domain/contestRoutePolicy";
import { previewStepOf, previewStepStart, previewStepsFor, type PreviewPage, type PreviewStep } from "./prepareModel";
import type { PublishDraft } from "./usePrepareSettings";
import styles from "./StudentPreview.module.scss";

type StudentPreviewProps = {
  draft: PublishDraft;
  contestType: string | undefined;
  page: PreviewPage;
  onPage(page: PreviewPage): void;
};

const STEP_FALLBACK: Record<PreviewStep, string> = { enter: "進場", answer: "作答", board: "排行榜" };
/** The preview's own path for each tab. */
function previewPaths(classroomId: string, contestId: string): Record<PreviewPage, string> {
  const solve = getExamPreviewSolvePath(classroomId, contestId);
  return {
    home: solve + "?page=overview",
    enter: getExamPreviewPath(classroomId, contestId),
    check: getExamPreviewPrecheckPath(classroomId, contestId),
    paper: solve + "?page=questions",
    board: solve + "?page=standings",
  };
}

/** A preview path reduced to what tells its pages apart: the path and its workspace page; the app adds other parameters as it goes. */
function pageKey(path: string): string {
  const url = new URL(path, window.location.origin);
  const page = url.searchParams.get("page");
  return url.pathname + (page ? "?page=" + page : "");
}

/** Which step a page inside the frame belongs to; pages outside the steps, such as the receipt, select none. */
function stepAt(path: string, paths: Record<PreviewPage, string>): PreviewStep | null {
  const key = pageKey(path);
  const page = (Object.keys(paths) as PreviewPage[]).find((name) => paths[name] === key);
  if (page) return previewStepOf(page);
  // The answering workspace's other pages, such as the review, are still answering.
  return key.startsWith(paths.paper.split("?")[0]) ? "answer" : null;
}

function sendTo(frame: HTMLIFrameElement | null, path: string) {
  frame?.contentWindow?.postMessage({ type: EXAM_PREVIEW_NAVIGATE, path }, window.location.origin);
}

/** The student pages are laid out at a laptop's size, then scaled to fit beside the settings. */
const SCREEN = { width: 1280, height: 800, minHeight: 640 };
/** The browser bar drawn above the frame. */
const CHROME = 28;

/** The real student pages in one frame, showing the unsaved settings: the teacher walks through them as a student would, the tabs jump ahead, and nothing is saved. */
export function StudentPreview({ draft, contestType, page, onPage }: StudentPreviewProps) {
  const { t } = useTranslation("contest");
  const { classroomId = "", contestId = "" } = useParams();
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 0.5, height: SCREEN.height });
  const { scale } = view;
  const latest = useRef(draft);
  const label = (key: PreviewStep) => t("examWorkspace.prepare.preview.step." + key, STEP_FALLBACK[key]);
  const studentSees = t("examWorkspace.prepare.path.studentSees", "學生看到");

  const paths = previewPaths(classroomId, contestId);
  // The frame loads once; after that it moves within itself, so the student's place and answers stay.
  const [src] = useState(() => paths[page]);
  const [at, setAt] = useState<string | null>(null);
  const shown = at === null ? previewStepOf(page) : stepAt(at, paths);
  // A setting the teacher touches sends the frame to the page it shows on.
  const requested = useRef(page);
  useEffect(() => {
    if (requested.current === page) return;
    requested.current = page;
    sendTo(frame.current, previewPaths(classroomId, contestId)[page]);
  }, [page, classroomId, contestId]);

  // The frame asks for the draft once it can show it; every later edit is sent as it happens.
  useEffect(() => {
    latest.current = draft;
    frame.current?.contentWindow?.postMessage({ type: EXAM_PREVIEW_DRAFT, draft }, window.location.origin);
  }, [draft]);
  useEffect(() => {
    const answer = (event: MessageEvent) => {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target || event.origin !== window.location.origin) return;
      if (event.data?.type === EXAM_PREVIEW_READY) {
        target.postMessage({ type: EXAM_PREVIEW_DRAFT, draft: latest.current }, window.location.origin);
      }
      if (event.data?.type === EXAM_PREVIEW_LOCATION && typeof event.data.path === "string") setAt(event.data.path);
    };
    window.addEventListener("message", answer);
    return () => window.removeEventListener("message", answer);
  }, []);

  useEffect(() => {
    const element = stage.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    // A laptop-wide screen scaled to the column's width, as tall as the column allows, so the frame fills the room.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const next = Math.max(0.2, Math.min(1, width / SCREEN.width));
      setView({ scale: next, height: Math.max(SCREEN.minHeight, Math.floor((height - CHROME) / next)) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.preview}>
      <div className={styles.tabs}>
        <span className={styles.tabsLabel}>{studentSees}</span>
        <div role="tablist" aria-label={studentSees} className={styles.tabList}>
          {previewStepsFor(contestType).map((step) => {
            const target = step === "enter" ? "enter" : previewStepStart(step, draft.cheatDetectionEnabled);
            return (
              <button key={step} type="button" role="tab" data-navigation="" aria-selected={shown === step} className={styles.tab}
                onClick={() => { sendTo(frame.current, paths[target]); onPage(target); }}>
                {label(step)}
              </button>
            );
          })}
        </div>
      </div>
      <div ref={stage} className={styles.stage}>
        <div className={styles.device} style={{ width: SCREEN.width * scale, height: view.height * scale + CHROME }}>
          <div className={styles.chrome} aria-hidden="true"><i /><i /><i /><span>q-judge.com</span></div>
          <div className={styles.viewport} style={{ height: view.height * scale }}>
            <iframe ref={frame} name={EXAM_PREVIEW_FRAME} src={src} title={studentSees} className={styles.frame}
              style={{ width: SCREEN.width, height: view.height, transform: `scale(${scale})` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
