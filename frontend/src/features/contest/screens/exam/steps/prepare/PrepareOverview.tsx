import { DomainEditor } from "@/features/contest/components/assessmentDomains/DomainEditor";
import { PersonalLength } from "@/features/contest/components/schedule/ExamLengthChoices";
import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Send as SendAlt, Settings } from "@popcornt/ui";
import { Catalog } from "@/shared/ui/kit/TeacherIcons";
import type { ContestDetail, ExamPaper } from "@/core/entities/contest.entity";
import { computeExamDurationMinutes } from "@/features/contest/domain/examPublishConfig";
import { getExamPublishIssueItems } from "@/features/contest/domain/examPublishIssues";
import { getExamPreviewPath } from "@/features/contest/domain/contestRoutePolicy";
import { shiftMinutes } from "../../../../domain/individualTiming";
import { Button, FormSection, Tabs, type TabItem, type TabsProps } from "@/shared/ui/kit";
import { examStepPath } from "../../../../domain/examLifecycle";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { IntroEditor, IntroSummary, NumberingChoice, PaperEditor, PaperSummary, TextAction, PhysicalRoomCells, VenueCells, VenueSummary } from "./PrepareBlocks";
import { PartEditButton, PreparePart } from "./PreparePart";
import {
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  buildPrepareStage,
  canUnpublish,
  formatStartLine,
  issueQuestions,
  tabForBlocker,
  type IssueKind,
  type PrepareTabKey,
} from "./prepareModel";
import { PublishCelebration } from "./PublishCelebration";
import { TimingChange } from "./TimingChange";
import { FLEXIBLE_WINDOW_MINUTES, ScheduleEditor } from "@/features/contest/components/schedule/ScheduleEditor";
import { ScheduleSummary } from "./ScheduleSummary";
import { momentText } from "@/shared/ui/kit/dateTime/localTime";
import { AudienceEditor, AudienceSummary } from "./AudienceEditor";
import { StageLine } from "./StageLine";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

type PrepareOverviewProps = {
  contest: ContestDetail;
  /** The paper's questions once loaded; a coding exam has none. */
  paper: ExamPaper | null;
  now: number;
  settings: PrepareSettings;
  tab: PrepareTabKey;
  tabEmphasis?: TabsProps<PrepareTabKey>["emphasis"];
  onCompose?(questionId?: string): void;
  onTab(tab: PrepareTabKey): void;
};

/** The prepare page as three tabs: the exam's settings edited in place, an overview of its paper, and the check before publishing. */
export function PrepareOverview({ contest, paper, now, settings, tab, tabEmphasis = "neutral", onTab, onCompose }: PrepareOverviewProps) {
  const { t, i18n } = useTranslation("contest");
  const navigate = useNavigate();
  // Set once a publish from this page lands; the teacher clears it.
  const [celebrating, setCelebrating] = useState(false);
  const { classroomId = "" } = useParams();
  const requestStep = useContext(ExamWorkspaceSlots)?.requestStep;
  const draft = settings.draft;
  if (!draft) return null;

  const isPaper = contest.contestType === "paper_exam";
  const issues = paper ? getExamPublishIssueItems(paper.questions) : null;
  const tiles = paper ? buildPaperTiles(paper.questions, issues ?? []) : isPaper ? [] : buildCodingTiles(contest.problems ?? []);
  const breakdown = paper ? buildPaperBreakdown(paper.questions) : isPaper ? null : buildCodingBreakdown(contest.problems ?? []);
  const count = breakdown?.count ?? contest.examQuestionsCount ?? 0;
  const fixes = issueQuestions(tiles).length;
  const readiness = buildPrepareReadiness({
    contestType: contest.contestType,
    startTime: draft.startTime,
    endTime: draft.endTime,
    status: contest.status,
    questionCount: count,
    issues,
    nowMs: now,
  });
  const stage = buildPrepareStage({
    emptyAudience: draft.assignedStudentIds?.length === 0,
    status: contest.status,
    startTime: draft.startTime,
    endTime: draft.endTime,
    questionCount: count,
    // Until the paper loads its fixes are unknown.
    individualMinutes: draft.individualDurationMinutes,
    issueCount: isPaper && !paper ? 0 : fixes,
    canPublish: readiness.canPublish,
    nowMs: now,
  });

  const path = (key: string, fallback: string) => t("examWorkspace.prepare." + key, fallback);
  const tabs: TabItem<PrepareTabKey>[] = [
    { key: "settings", label: path("tab.settings", "考試設定"), icon: Settings },
    { key: "paper", label: path("tab.paper", "題目設定"), icon: Catalog },
    { key: "publish", label: contest.status === "draft" ? path("tab.publish", "發布確認") : path("tab.status", "發布狀態"), icon: SendAlt },
  ];
  const change = (target: PrepareTabKey) => <PartEditButton label={path("tab.change", "修改")} onClick={() => onTab(target)} />;

  const compose = (questionId?: string) => {
    if (onCompose) return onCompose(questionId);
    if (questionId && classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose") + "?edit_item=" + encodeURIComponent(questionId));
    } else if (requestStep) {
      requestStep("compose");
    } else if (classroomId) {
      navigate(examStepPath(classroomId, contest.id, "compose"));
    }
  };
  const issueLabel = (kind: IssueKind) =>
    kind === "missingAnswer"
      ? t("examWorkspace.prepare.issueMissingAnswer", "缺參考答案")
      : t("examWorkspace.prepare.issueDefaultContent", "預設題幹待修改");
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const duration = draft.individualDurationMinutes;
  const locked = duration && contest.status === "published" && now >= Date.parse(contest.startTime);
  const formatMoment = (time: string) => momentText(time, i18n.language);
  const timingSummary = duration
    ? t("individual.duration", "每人 {{minutes}} 分鐘", { minutes: duration })
      + (draft.endTime ? t("individual.horizon", " · 最晚收卷 {{time}}", { time: formatMoment(shiftMinutes(draft.endTime, duration)) }) : "")
    : "";
  const windowSummary = <ScheduleSummary startTime={draft.startTime} endTime={draft.endTime} endsInPast={readiness.endsInPast}
    captions={duration
      ? { start: t("individual.opens", "開放時間"), end: t("individual.latest", "截止時間") }
      : { start: t("examWorkspace.publish.startAt", "開始時間"), end: t("examWorkspace.publish.endAt", "結束時間") }}
    meta={timingSummary || undefined} />;
  const typeLabel = t("examWorkspace.types." + contest.contestType, isPaper ? "一般測驗" : "程式考試");
  const paperSummary = <PaperSummary count={count} totalScore={breakdown?.totalScore ?? 0} fixes={fixes} typeLabel={typeLabel} />;

  const canToggle = Boolean(contest.permissions?.canToggleStatus);
  const stageAction = !canToggle ? undefined
    : contest.status === "draft"
      ? {
        kind: "publish" as const, label: path("publishExam", "發布考試"), disabled: settings.busy || draft.assignedStudentIds?.length === 0 || !minutes || minutes <= 0,
        onClick: () => void settings.toggleStatus().then((next) => setCelebrating(next === "published")),
      }
      : canUnpublish(contest.status, contest.startTime, now)
        ? { kind: "retract" as const, label: path("retract", "撤回發布"), disabled: settings.busy, onClick: () => void settings.toggleStatus() }
        : undefined;
  const titles = {
    audience: t("audience.title", "應考對象"),
    intro: path("part.intro", "名稱與說明"),
    paper: isPaper ? path("paperTitle", "試卷") : path("problemsTitle", "題目"),
    schedule: duration ? t("createModal.async", "彈性時段") : t("createModal.sync", "固定時段"),
    timing: t("createModal.timingStep", "考試時間"),
    venue: path("part.venue", "作答設定"),
    physical: path("part.physical", "實體考場設定"),
  };
  /*
   * A draft that turns flexible opens for a week, since a window as long as the sitting gives students no choice of when;
   * one that turns fixed ends a sitting's length after its start. A published exam keeps its window and only confirms.
   */
  const switchTiming = (next: number | null) => {
    if (contest.status !== "draft" || !draft.startTime) return settings.changeTiming(next);
    const span = next ? FLEXIBLE_WINDOW_MINUTES : duration ?? 60;
    return settings.changeTiming(next, { startTime: draft.startTime, endTime: shiftMinutes(draft.startTime, span) });
  };
  const timingChoice = !isPaper && !settings.conflict && (contest.permissions?.canChangeTiming || contest.permissions?.canEditContest);

  return (
    <div className={styles.page}>
      <Tabs emphasis={tabEmphasis} label={path("tab.label", "準備")} tabs={tabs} current={tab} onSelect={onTab}>
        {tab === "settings" && <>
          <PreparePart title={titles.intro}><IntroEditor contestId={contest.id} draft={draft} settings={settings} /></PreparePart>
          <PreparePart title={titles.audience}>
            <AudienceEditor key={contest.id} contestId={contest.id} value={draft.assignedStudentIds ?? null}
              locked={contest.status !== "draft" || !contest.permissions?.canEditContest || contest.permissions.canEditAudience === false}
              canPrune={contest.status === "draft" && contest.permissions?.canEditContest && contest.permissions.canPruneAudience}
              onChange={(ids) => settings.updateField("assignedStudentIds", ids)} />
          </PreparePart>
          <PreparePart title={titles.timing}>
            {timingChoice && (
              <TimingChange flexible={!!duration} confirm={contest.status !== "draft"} endInput={settings.endInput}
                defaultMinutes={minutes !== null && minutes > 0 && minutes <= 180 ? minutes : 60}
                busy={settings.busy} disabled={!contest.permissions?.canChangeTiming} onChange={switchTiming} />
            )}
            {settings.conflict && (
              <div role="alert">
                <p>{t("individual.conflict", "時段已由其他人修改。請載入最新設定後重新確認。")}</p>
                <Button size="sm" disabled={settings.busy} onClick={settings.reloadSchedule}>
                  {t("individual.reload", "載入最新時段")}
                </Button>
              </div>
            )}
            {!isPaper && contest.permissions?.canEditContest && contest.permissions.canChangeTiming === false && (
              <p className={styles.hint}>{t("individual.timingLocked", "已有學生開始作答，無法切換時段類型。")}</p>
            )}
            {locked ? windowSummary : <>
              <ScheduleEditor individual={!!duration} startInput={settings.startInput} endInput={settings.endInput} invalid={minutes !== null && minutes <= 0}
                personalMinutes={duration} checkPast={contest.status === "draft"}
                onWindow={(start, end) => void settings.changeWindow(start, end)} />
              {duration && <p className={styles.hint}>{t("individual.windowHint", "學生可在開放期間內自行開始考試。只要在截止前開始，即可享有完整的作答時間。")}</p>}
            </>}
          </PreparePart>
          {duration && !locked && (
            <PreparePart title={t("individual.limit", "每人作答時間")}>
              <PersonalLength key={contest.id} value={duration} onPick={(value) => {
                if (value !== duration) void settings.changeMinutes(value);
              }} />
              <p className={styles.hint}>
                {t("individual.limitHint", "學生開始作答後才計時，時間到自動交卷。")}
                {draft.endTime && " " + t("individual.startBefore", "須在 {{time}} 前開始作答。", {
                  time: formatMoment(draft.endTime),
                })}
              </p>
            </PreparePart>
          )}
          <FormSection as="h2" title={titles.venue} layout="grid"><VenueCells draft={draft} settings={settings} /></FormSection>
          <FormSection as="h2" title={titles.physical} layout="grid"><PhysicalRoomCells draft={draft} settings={settings} /></FormSection>
        </>}
        {tab === "paper" && <>
          <PreparePart title={t("domains.title")}>
            <DomainEditor contestId={contest.id} tiles={tiles} />
          </PreparePart>
          {isPaper && (
            <PreparePart title={path("path.numberingLabel", "題組題號")}>
              <NumberingChoice label={path("path.numberingLabel", "題組題號")} draft={draft} settings={settings} />
            </PreparePart>
          )}
          <PreparePart title={titles.paper}
            action={count > 0 && <TextAction label={path("tab.openEditor", "開啟題目編輯") + " →"} onClick={() => compose()} />}>
            {count > 0 && paperSummary}
            <PaperEditor tiles={tiles} count={count} issueLabel={issueLabel} onCompose={compose} opensQuestion={isPaper} />
          </PreparePart>
        </>}
        {tab === "publish" && <>
          {celebrating
            ? <PublishCelebration start={formatStartLine(draft.startTime, i18n.language)}
              previewHref={classroomId ? getExamPreviewPath(classroomId, contest.id) : undefined} onDone={() => setCelebrating(false)} />
            : <StageLine stage={stage} onJump={(blocker) => onTab(tabForBlocker(blocker))} action={stageAction} />}
          <PreparePart title={titles.intro} action={change("settings")}><div><IntroSummary draft={draft} /></div></PreparePart>
          <PreparePart title={titles.audience} action={change("settings")}>
            <AudienceSummary value={draft.assignedStudentIds ?? null} />
          </PreparePart>
          <PreparePart title={titles.paper} action={change("paper")}>{paperSummary}</PreparePart>
          <PreparePart title={titles.schedule} action={change("settings")}>{windowSummary}</PreparePart>
          <PreparePart title={titles.venue} action={change("settings")}><VenueSummary draft={draft} /></PreparePart>
          <PreparePart title={titles.physical} action={change("settings")}><VenueSummary draft={draft} physical /></PreparePart>
        </>}
      </Tabs>
    </div>
  );
}
