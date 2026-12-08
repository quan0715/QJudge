import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ArrowRight } from "@carbon/icons-react";
import { ExamTypeIllustration, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScore, formatScoreCompact } from "@/shared/utils/scoreFormat";
import { formatExamDuration } from "../../../../utils/examWorkspaceFormat";
import { useContestResultDashboard } from "../../../../components/admin/statistics/useContestResultDashboard";
import { useContestAdmin } from "../../../../contexts";
import { examStepPath } from "../../../../domain/examLifecycle";
import { isOpenAppeal } from "../../../../domain/gradeAppeals";
import { useExamGradingProgressQuery } from "../../../../hooks/useExamGradingProgress";
import { useGradeAppeals } from "../../../../hooks/useGradeAppeals";
import type { AdminPanelProps } from "../../../../modules/types";
import { useRequestExamStep } from "../../ExamWorkspaceSlots";
import { rateTone } from "../results/resultsModel";
import { ScoreHistogram } from "../results/ScoreHistogram";
import { useResultsData } from "../results/useResultsData";
import { EntryIllustration } from "./EntryIllustration";
import { AttemptRing, GradingRing } from "./AttemptRings";
import { countAttempts, currentEntry, examWindow, ENTRIES, entryStep, passSummary, stackQuestions, type EntryKey, type QuestionStack } from "./overviewModel";
import styles from "./OverviewStep.module.scss";

const DASH = "—";
const TICK_MS = 30_000;
const STACK_PARTS = ["full", "partial", "zero", "pending", "unanswered"] as const;

function Cell({ label, span, className, hideLabel, children }: { label: string; span?: 2 | 4; className?: string; hideLabel?: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className={[styles.cell, className].filter(Boolean).join(" ")} data-span={span}>
      {!hideLabel && <h2 className={styles.label}>{label}</h2>}
      {children}
    </section>
  );
}

function StackRow({ stack }: { stack: QuestionStack }) {
  const rate = stack.rate === null ? DASH : Math.round(stack.rate * 100) + "%";
  return (
    <li aria-label={stack.label + " " + rate} className={styles.stackRow}>
      <span className={styles.stackLabel}>{stack.label}</span>
      <span className={styles.stackBar} aria-hidden="true">
        {stack.total > 0 && STACK_PARTS.map((part) => stack[part] > 0 && (
          <i key={part} data-part={part} style={{ flexGrow: stack[part] }} />
        ))}
      </span>
      <span className={styles.stackRate} data-low={stack.rate !== null && stack.rate < 0.4 || undefined}>{rate}</span>
    </li>
  );
}

/** The exam's home: what it is, where to go next, and how it is going, read left to right and top to bottom. */
export default function OverviewStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { classroomId = "" } = useParams();
  const requestStep = useRequestExamStep();
  const { participants, initialLoading } = useContestAdmin();
  const results = useResultsData(contest);
  const dashboard = useContestResultDashboard(contest, 0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  const startMs = contest ? Date.parse(contest.startTime) : 0;
  const endMs = contest ? Date.parse(contest.endTime) : 0;
  const ended = now >= endMs;
  const isPaper = contest?.contestType === "paper_exam";
  const gradable = Boolean(contest) && isPaper && contest?.status === "published" && ended;
  const progress = useExamGradingProgressQuery(contestId, gradable).data ?? null;
  const { appeals } = useGradeAppeals(contestId, gradable && Boolean(contest?.resultsPublished));
  if (!contest) return null;

  const pendingAppeals = appeals.filter(isOpenAppeal).length;
  const attempts = countAttempts(participants);
  const summary = dashboard.data?.summary;
  const maxTotal = summary?.maxTotalScore ?? 0;
  const pass = passSummary(results.totals, maxTotal);
  const bands = dashboard.data?.scoreDistribution ?? [];
  const stacks = stackQuestions(results.data);
  const submissions = results.data.students.reduce((sum, student) => sum + (student.submissions ?? 0), 0);
  const running = now >= startMs && !ended;
  // Coding exams keep their questions as problems.
  const questionCount = isPaper ? contest.examQuestionsCount ?? 0 : contest.problems?.length ?? 0;

  const integrity = [
    contest.requiresFullscreen && t("examWorkspace.overview.integrityFullscreen"),
    contest.cheatDetectionEnabled && t("examWorkspace.overview.integrityDetection"),
    contest.webcamRequired && t("examWorkspace.overview.integrityWebcam"),
  ].filter(Boolean).join(" · ") || t("examWorkspace.overview.integrityOff");
  const schedule = examWindow(contest.startTime, contest.endTime);
  // Three to a row: what the exam is, then when it runs, then how it is guarded across the full width.
  const settings: [string, string][] = [
    [t("examWorkspace.overview.type"), t("examWorkspace.types." + contest.contestType)],
    [t("examWorkspace.overview.questions"), [t("examWorkspace.overview.questionCount", { count: questionCount }),
      maxTotal ? t("examWorkspace.overview.fullMark", { score: formatScoreCompact(maxTotal) }) : ""].filter(Boolean).join(" · ")],
    [t("examWorkspace.overview.participants"), t("examWorkspace.overview.participantCount", { count: participants.length })],
    [t("examWorkspace.overview.startsAt"), schedule.start],
    [t("examWorkspace.overview.endsAt"), schedule.end],
    [t("examWorkspace.overview.length"), formatExamDuration(Math.max(0, Math.round((endMs - startMs) / 60_000)), t)],
    [t("examWorkspace.overview.integrity"), integrity],
  ];

  const entryStatus: Record<EntryKey, string> = {
    prepare: [t("examWorkspace.overview.questionCount", { count: questionCount }),
      t(contest.status === "draft" ? "examWorkspace.overview.draft" : "examWorkspace.overview.published")].join(" · "),
    proctor: running ? t("examWorkspace.overview.answering", { count: attempts.active })
      : t(ended ? "examWorkspace.overview.ended" : "examWorkspace.overview.notOpened"),
    grade: !isPaper ? t("examWorkspace.overview.submissions", { count: submissions })
      : progress ? [t("examWorkspace.overview.pendingGrading", { count: progress.pending }),
        pendingAppeals ? t("examWorkspace.overview.appealCount", { count: pendingAppeals }) : ""].filter(Boolean).join(" · ")
      : DASH,
    results: t(contest.resultsPublished ? "examWorkspace.overview.resultsPublished" : "examWorkspace.overview.resultsUnpublished"),
  };

  const current = currentEntry({
    status: contest.status, startMs, endMs, resultsPublished: Boolean(contest.resultsPublished),
    autoGraded: !isPaper, grading: progress,
  }, now);
  const coding = !isPaper;
  const legendKey = (part: (typeof STACK_PARTS)[number]) => "examWorkspace.overview." + (coding ? "coding" : "paper") + "." + part;
  const average = summary && results.totals.length ? summary.averageScore : null;

  return (
    <div className={styles.page}>
      <div className={styles.grid}>
        <Cell label={t("examWorkspace.overview.settings")} span={2} className={styles.settings} hideLabel>
          <div className={styles.nameRow}>
            <p className={styles.name}>{contest.name}</p>
            <ExamTypeIllustration type={contest.contestType} size="md" />
          </div>
          <dl className={styles.facts}>
            {settings.map(([label, value], index) => (
              <div key={label} data-wide={index === settings.length - 1 || undefined}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </Cell>

        <nav aria-label={t("examWorkspace.overview.entries")} className={styles.entries}>
          {ENTRIES.map((key) => {
            const isCurrent = key === current;
            const step = entryStep(key, contest.status);
            return (
              <Link key={key} to={examStepPath(classroomId, contest.id, step)} className={styles.entry} data-entry={key}
                aria-current={isCurrent ? "step" : undefined}
                onClick={(event) => { event.preventDefault(); requestStep(step); }}>
                <EntryIllustration entry={key} />
                <span className={styles.entryFoot}>
                  <span className={styles.entryText}>
                    <span className={styles.entryName}>{t("examWorkspace.overview.entry." + key)}</span>
                    <span className={styles.entryStatus}>{entryStatus[key]}</span>
                  </span>
                  <span className={styles.entryGo} aria-hidden="true">
                    <ArrowRight size={16} />
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Coding exams are judged automatically, so their attempts take the grading block's place too. */}
        <Cell label={t("examWorkspace.overview.attempts")} span={isPaper ? undefined : 2}>
          {initialLoading ? (
            <div className={styles.rings}>
              <SkeletonBlock width={96} height={96} shape="circle" />
              <div className={styles.ringLegend}>
                <SkeletonLine size="xs" width={72} />
                <SkeletonLine size="xs" width={72} />
                <SkeletonLine size="xs" width={72} />
              </div>
            </div>
          ) : (
            <AttemptRing attempts={attempts} />
          )}
        </Cell>

        {isPaper && (
          <Cell label={t("examWorkspace.overview.grading")}>
            {gradable && !progress && dashboard.loading ? (
              <div className={styles.rings}>
                <SkeletonBlock width={96} height={96} shape="circle" />
                <div className={styles.ringLegend}>
                  <SkeletonLine size="xs" width={78} />
                  <SkeletonLine size="xs" width={64} />
                </div>
              </div>
            ) : (
              <GradingRing grading={progress} />
            )}
          </Cell>
        )}

        <Cell label={t("examWorkspace.overview.passRate")}>
          {results.loading || dashboard.loading ? (
            <>
              <SkeletonLine size="lg" width={68} />
              <SkeletonBlock width="100%" height={4} shape="pill" className={styles.meterSkeleton} />
              <SkeletonLine size="xs" width={48} className={styles.note} />
            </>
          ) : (
            <>
              <p className={styles.figure} data-tone={rateTone(pass.rate)}>{pass.rate === null ? DASH : Math.round(pass.rate * 100) + "%"}</p>
              {pass.rate !== null && <>
                <span className={styles.meter} data-tone={rateTone(pass.rate)} aria-hidden="true"><i style={{ width: pass.rate * 100 + "%" }} /></span>
                <p className={styles.note}>{`${pass.passed} / ${pass.total}`}</p>
              </>}
            </>
          )}
        </Cell>

        {isPaper ? (
          <Cell label={t("examWorkspace.overview.appeals")}>
            <p className={styles.figure} data-alert={pendingAppeals > 0 || undefined}>{pendingAppeals}</p>
          </Cell>
        ) : (
          <Cell label={t("examWorkspace.overview.submissionsTotal")}>
            {results.loading ? (
              <SkeletonLine size="lg" width={56} />
            ) : (
              <p className={styles.figure} data-tone="brand">{submissions}</p>
            )}
          </Cell>
        )}

        <Cell label={t("examWorkspace.overview.distribution")} span={2}>
          {dashboard.loading ? (
            <>
              <SkeletonLine size="lg" width={128} />
              <SkeletonLine size="xs" width="54%" className={styles.note} />
              <div className={styles.distributionSkeleton} aria-hidden="true">
                {[28, 44, 68, 90, 76, 52, 34].map((pct, index) => (
                  <SkeletonBlock key={index} width={6} height={`${pct}%`} shape="pill" />
                ))}
              </div>
            </>
          ) : (
            <>
              <p className={styles.average}>
                <span className={styles.figure}>{average === null ? DASH : formatScore(average)}</span>
                {maxTotal > 0 && <span className={styles.averageOf}>{t("examWorkspace.overview.averageOf", { max: formatScoreCompact(maxTotal) })}</span>}
              </p>
              {average !== null && summary && (
                <p className={styles.note}>{t("examWorkspace.overview.figures", {
                  median: formatScore(summary.medianScore),
                  highest: formatScoreCompact(Math.max(...results.totals)),
                  lowest: formatScoreCompact(Math.min(...results.totals)),
                })}</p>
              )}
              <ScoreHistogram bands={bands} average={average} maxTotal={maxTotal} />
            </>
          )}
        </Cell>

        <Cell label={t("examWorkspace.overview.questionsTitle")} span={2}>
          {results.loading ? (
            <div className={styles.stacksSkeleton} aria-hidden="true">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className={styles.stackRow}>
                  <SkeletonLine size="xs" width={20} />
                  <SkeletonBlock width="100%" height={6} shape="pill" />
                  <SkeletonLine size="xs" width={36} />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className={styles.legend} aria-hidden="true">
                {STACK_PARTS.filter((part) => part !== "pending" || stacks.some((stack) => stack.pending > 0)).map((part) => (
                  <span key={part}><i data-part={part} />{t(legendKey(part))}</span>
                ))}
              </div>
              <ol className={styles.stacks}>
                {stacks.map((stack) => <StackRow key={stack.id} stack={stack} />)}
              </ol>
            </>
          )}
        </Cell>
      </div>
    </div>
  );
}
