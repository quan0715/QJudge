import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { EXAM_PREVIEW_DRAFT, EXAM_PREVIEW_READY } from "@/features/contest/components/preview/ExamPreviewDraftBridge";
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
/** The student pages are laid out at a laptop's size, then scaled to fit beside the settings. */
const SCREEN = { width: 1280, height: 800 };

/** The real student pages in a frame, showing the unsaved settings: the teacher can click through them, and nothing is saved. */
export function StudentPreview({ draft, contestType, page, onPage }: StudentPreviewProps) {
  const { t } = useTranslation("contest");
  const { classroomId = "", contestId = "" } = useParams();
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const latest = useRef(draft);
  const label = (key: PreviewPage) => t("examWorkspace.prepare.preview.page." + key, PAGE_FALLBACK[key]);
  const studentSees = t("examWorkspace.prepare.path.studentSees", "學生看到");

  const src = {
    home: getExamPreviewSolvePath(classroomId, contestId) + "?page=overview",
    enter: getExamPreviewPath(classroomId, contestId),
    check: getExamPreviewPrecheckPath(classroomId, contestId),
    paper: getExamPreviewSolvePath(classroomId, contestId) + "?page=questions",
    board: getExamPreviewSolvePath(classroomId, contestId) + "?page=standings",
  }[page];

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
            <button key={key} type="button" role="tab" data-navigation="" aria-selected={page === key} className={styles.tab}
              onClick={() => onPage(key)}>
              {label(key)}
            </button>
          ))}
        </div>
      </div>
      <div ref={stage} className={styles.stage}>
        <div className={styles.device} style={{ height: SCREEN.height * scale + 28 }}>
          <div className={styles.chrome} aria-hidden="true"><i /><i /><i /><span>q-judge.com</span></div>
          <div className={styles.viewport} style={{ height: SCREEN.height * scale }}>
            <iframe ref={frame} key={src} src={src} title={studentSees + "：" + label(page)} className={styles.frame}
              style={{ width: SCREEN.width, height: SCREEN.height, transform: `scale(${scale})` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
