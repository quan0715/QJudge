import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { EXAM_PREVIEW_DRAFT, EXAM_PREVIEW_LOCATION, EXAM_PREVIEW_NAVIGATE, EXAM_PREVIEW_READY } from "@/features/contest/components/preview/ExamPreviewDraftBridge";
import { getExamPreviewPath, getExamPreviewPrecheckPath, getExamPreviewSolvePath } from "@/features/contest/domain/contestRoutePolicy";
import { previewPagesFor, type PreviewPage } from "./prepareModel";
import type { PublishDraft } from "./usePrepareSettings";
import styles from "./StudentPreview.module.scss";

type StudentPreviewProps = {
  draft: PublishDraft;
  contestType: string | undefined;
  page: PreviewPage;
  onPage(page: PreviewPage): void;
};

const PAGE_FALLBACK: Record<PreviewPage, string> = { home: "考試首頁", enter: "進場", check: "開考前檢查", paper: "作答", board: "排行榜" };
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

/** Which tab a page inside the frame belongs to; pages without a tab, such as the receipt, select none. */
function pageAt(path: string, paths: Record<PreviewPage, string>): PreviewPage | null {
  return (Object.keys(paths) as PreviewPage[]).find((key) => paths[key] === path) ?? null;
}

function sendTo(frame: HTMLIFrameElement | null, path: string) {
  frame?.contentWindow?.postMessage({ type: EXAM_PREVIEW_NAVIGATE, path }, window.location.origin);
}

/** The student pages are laid out at a laptop's size, then scaled to fit beside the settings. */
const SCREEN = { width: 1280, height: 800 };

/** The real student pages in one frame, showing the unsaved settings: the teacher walks through them as a student would, the tabs jump ahead, and nothing is saved. */
export function StudentPreview({ draft, contestType, page, onPage }: StudentPreviewProps) {
  const { t } = useTranslation("contest");
  const { classroomId = "", contestId = "" } = useParams();
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const latest = useRef(draft);
  const label = (key: PreviewPage) => t("examWorkspace.prepare.preview.page." + key, PAGE_FALLBACK[key]);
  const studentSees = t("examWorkspace.prepare.path.studentSees", "學生看到");

  const paths = previewPaths(classroomId, contestId);
  // The frame loads once; after that it moves within itself, so the student's place and answers stay.
  const [src] = useState(() => paths[page]);
  const [at, setAt] = useState<string | null>(null);
  const shown = at === null ? page : pageAt(at, paths);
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
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / SCREEN.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.preview}>
      <div className={styles.tabs}>
        <span className={styles.tabsLabel}>{studentSees}</span>
        <div role="tablist" aria-label={studentSees} className={styles.tabList}>
          {previewPagesFor(contestType).map((key) => (
            <button key={key} type="button" role="tab" data-navigation="" aria-selected={shown === key} className={styles.tab}
              onClick={() => { sendTo(frame.current, paths[key]); onPage(key); }}>
              {label(key)}
            </button>
          ))}
        </div>
      </div>
      <div ref={stage} className={styles.stage}>
        <div className={styles.device} style={{ height: SCREEN.height * scale + 28 }}>
          <div className={styles.chrome} aria-hidden="true"><i /><i /><i /><span>q-judge.com</span></div>
          <div className={styles.viewport} style={{ height: SCREEN.height * scale }}>
            <iframe ref={frame} src={src} title={studentSees} className={styles.frame}
              style={{ width: SCREEN.width, height: SCREEN.height, transform: `scale(${scale})` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
