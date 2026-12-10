import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { buildPaperQuestionLabels, formatPaperQuestionLabel } from "@/features/contest/domain/paperQuestionLabels";
import { ExamOverviewLayout } from "../../../../components/layout/ExamOverviewLayout";
import { PREVIEW_PAGES, plainPromptPreview, type PreviewPage } from "./prepareModel";
import type { PublishDraft } from "./usePrepareSettings";
import styles from "./StudentPreview.module.scss";

/** Where on the student's screen the last edit landed, and a count that restarts the highlight on every edit. */
export type PreviewFlash = { area: PreviewArea; seq: number };
export type PreviewArea = "title" | "description" | "rules" | "schedule" | "checks" | "rejoin" | "attend" | "paper" | "board";

type StudentPreviewProps = {
  draft: PublishDraft;
  contest: ContestDetail;
  paper: ExamPaper | null;
  page: PreviewPage;
  onPage(page: PreviewPage): void;
  flash: PreviewFlash | null;
};

const PAGE_FALLBACK: Record<PreviewPage, string> = { home: "考試首頁", check: "開考前檢查", attend: "簽到", paper: "試卷", board: "排行榜" };
const stripTags = (text: string) => text.replace(/<[^>]+>/g, "");

/** What students will see, drawn from the unsaved settings: a page at a time in a browser-like frame that cannot be used. */
export function StudentPreview({ draft, contest, paper, page, onPage, flash }: StudentPreviewProps) {
  const { t } = useTranslation("contest");
  const preview = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.preview." + key, fallback, options);
  const lit = (area: PreviewArea) => (flash?.area === area ? "" : undefined);
  const screenRef = useRef<HTMLDivElement>(null);
  const seq = flash?.seq ?? 0;
  // Replay the highlight on each edit without remounting the screen, so its scroll holds while the teacher types.
  useEffect(() => {
    const animations = screenRef.current?.getAnimations?.({ subtree: true }) ?? [];
    for (const animation of animations) {
      animation.cancel();
      animation.play();
    }
  }, [seq]);

  return (
    <div className={styles.preview}>
      <div className={styles.tabs}>
        <span className={styles.tabsLabel}>{t("examWorkspace.prepare.path.studentSees", "學生看到")}</span>
        <div role="tablist" aria-label={t("examWorkspace.prepare.path.studentSees", "學生看到")} className={styles.tabList}>
          {PREVIEW_PAGES.map((key) => (
            <button key={key} type="button" role="tab" data-navigation="" aria-selected={page === key} className={styles.tab}
              onClick={() => onPage(key)}>
              {preview("page." + key, PAGE_FALLBACK[key])}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.stage}>
        <div className={styles.device} role="tabpanel" aria-label={preview("page." + page, PAGE_FALLBACK[page])}>
          <div className={styles.chrome} aria-hidden="true"><i /><i /><i /><span>q-judge.com</span></div>
          <div ref={screenRef} className={styles.screen} data-testid="student-frame" inert>
            {page === "home" && <HomePage draft={draft} lit={lit} />}
            {page === "check" && <CheckPage draft={draft} lit={lit} />}
            {page === "attend" && (
              <div className={styles.page}>
                <h2 className={styles.title}>{preview("attendTitle", "簽到")}</h2>
                <div data-flash={lit("attend")}>
                  {draft.attendanceCheckEnabled ? (
                    <>
                      <p className={styles.text}>{preview("attendScan", "掃描投影上的 QR Code，並拍下以下照片")}</p>
                      <div className={styles.photos}>
                        <span>{preview("photoRoom", "後鏡頭：考場")}</span>
                        {draft.attendancePhotoPolicy === "room_and_selfie" && <span>{preview("photoSelfie", "前鏡頭：自拍")}</span>}
                      </div>
                    </>
                  ) : <p className={styles.skipped}>{preview("attendOff", "這場考試不用簽到，學生不會看到這一頁")}</p>}
                </div>
              </div>
            )}
            {page === "paper" && <PaperPage draft={draft} contest={contest} paper={paper} lit={lit} />}
            {page === "board" && (
              <div className={styles.page}>
                <h2 className={styles.title}>{preview("boardTitle", "排行榜")}</h2>
                <div data-flash={lit("board")}>
                  {draft.scoreboardVisibleDuringContest ? (
                    <ol className={styles.board}>
                      {[1, 2, 3].map((rank) => <li key={rank}><span>{rank}</span><span>○○○</span><span>—</span></li>)}
                    </ol>
                  ) : <p className={styles.skipped}>{preview("boardOff", "考試期間學生看不到排行榜")}</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type Lit = (area: PreviewArea) => "" | undefined;

function HomePage({ draft, lit }: { draft: PublishDraft; lit: Lit }) {
  const { t } = useTranslation("contest");
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const scheduled = minutes !== null && minutes > 0;
  const flashArea = (["title", "description", "rules", "schedule"] as const).find((area) => lit(area) !== undefined);
  return (
    <div className={styles.home} data-flash={flashArea}>
      <ExamOverviewLayout
        title={draft.name.trim() || "—"}
        description={draft.description || t("workspace.overview.defaultDescription", "請閱讀考試資訊，準備好後即可進入作答。")}
        rules={draft.rules.trim() ? { title: t("workspace.overview.rules", "應試規則"), body: draft.rules } : null}
        schedule={scheduled ? { startTime: draft.startTime, endTime: draft.endTime, duration: formatExamDuration(minutes, t) } : undefined}
        facts={scheduled ? [] : [{ key: "schedule", label: t("examWorkspace.prepare.preview.when", "考試時間"), value: t("examWorkspace.prepare.preview.unscheduled", "尚未公布") }]}
      />
    </div>
  );
}

function CheckPage({ draft, lit }: { draft: PublishDraft; lit: Lit }) {
  const { t } = useTranslation("contest");
  const preview = (key: string, fallback: string) => t("examWorkspace.prepare.preview." + key, fallback);
  const sources = [t("precheck.entryDevice.source.screenShare", "螢幕畫面"), ...(draft.webcamRequired ? [t("precheck.entryDevice.source.webcam", "Webcam")] : [])].join("、");
  const rules = [
    { title: t("precheck.ruleScreen", "全螢幕作答"), text: t("precheck.instruction.keepFullscreen", "請全程維持全螢幕，離開全螢幕會被記錄。") },
    { title: t("precheck.entryDevice.monitoring", "監考來源"), text: t("precheck.instruction.recorded", "考試期間會記錄{{sources}}，供監考人員抽查。", { sources }) },
    { title: t("precheck.ruleSubmit", "儲存與交卷"), text: t("precheck.instruction.autoSubmit", "作答內容即時自動儲存，時間結束後自動交卷。") },
  ];
  return (
    <div className={styles.page}>
      <h2 className={styles.title}>{t("precheck.instruction.title", "作答規範")}</h2>
      <div data-flash={lit("checks")}>
        {draft.cheatDetectionEnabled ? (
          <ul className={styles.rules}>
            {rules.map((rule) => <li key={rule.title}><strong>{rule.title}</strong><span>{stripTags(rule.text)}</span></li>)}
          </ul>
        ) : <p className={styles.skipped}>{preview("checkOff", "這場考試不用開考前檢查")}</p>}
      </div>
      <p className={styles.text} data-flash={lit("rejoin")}>
        {draft.allowMultipleJoins ? preview("rejoinOn", "斷線後可以直接重新進入") : preview("rejoinOff", "斷線後需等老師解鎖才能繼續")}
      </p>
    </div>
  );
}

function PaperPage({ draft, contest, paper, lit }: { draft: PublishDraft; contest: ContestDetail; paper: ExamPaper | null; lit: Lit }) {
  const { t } = useTranslation("contest");
  const isPaper = contest.contestType === "paper_exam";
  const questions = [...(paper?.questions ?? [])].sort((a, b) => a.order - b.order);
  const labels = buildPaperQuestionLabels(questions, draft.expandQuestionNumbers);
  const items = isPaper
    ? questions.slice(0, 6).map((question) => ({ id: question.id, number: formatPaperQuestionLabel(labels.get(question.id)?.label ?? ""), text: plainPromptPreview(question.prompt, 60) }))
    : (contest.problems ?? []).slice(0, 6).map((problem) => ({ id: problem.id, number: problem.label, text: problem.title }));
  return (
    <div className={styles.page}>
      <h2 className={styles.title}>{draft.name.trim() || "—"}</h2>
      <div data-flash={lit("paper")}>
        {items.length > 0 ? (
          <ol className={styles.questions}>
            {items.map((item) => (
              <li key={item.id}><span className={styles.number} data-testid="preview-number">{item.number}</span><span>{item.text}</span></li>
            ))}
          </ol>
        ) : <p className={styles.skipped}>{t("examWorkspace.prepare.preview.noQuestions", "這份試卷還沒有題目")}</p>}
      </div>
    </div>
  );
}
