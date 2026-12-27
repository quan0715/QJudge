import { OriginalButton } from "@/shared/ui/questionLanguage/OriginalButton";
import { useQuestionLanguage } from "@/shared/ui/questionLanguage/useQuestionLanguage";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "@popcornt/ui";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { candidateEnd } from "../../domain/individualTiming";
import { examOverview, formatDuration } from "../../domain/examOverview";
import { resolveContestStudentStatus } from "../../domain/studentExamStatus";
import { StudentExamStatusLabel } from "../StudentExamStatusLabel";
import { CodingGuide } from "./CodingGuide";
import { ExamConditions } from "./overview/ExamConditions";
import { OverviewAnnouncements } from "./overview/OverviewAnnouncements";
import { useExamDetails } from "./overview/useExamDetails";
import { useNowMs } from "../../hooks/useNowMs";
import styles from "./ExamInfoPanel.module.scss";

export function ExamInfoPanel({ contest, onStartTour }: { contest: ContestDetail; onStartTour?: () => void }) {
  const { t, i18n } = useTranslation("contest");
  const { courseName = contest.boundClassroomName, announcements } = useExamDetails(contest.id);
  const language = useQuestionLanguage(contest.instructionTranslation, "instructions", contest.id);
  const description = language.fields?.description ?? contest.description;
  const rules = language.fields?.rules ?? contest.rules;
  const overview = examOverview(contest, i18n.language);
  const { coding, minutes, waiting, duration, valid } = overview;
  const status = resolveContestStudentStatus(contest, useNowMs() + (minutes ? contest.serverTimeOffsetMs ?? 0 : 0));
  const times = [
    [waiting ? t("individual.opens", "開放時間") : t("startTime", "開始時間"), (minutes && contest.startedAt) || contest.startTime],
    [waiting ? t("individual.lastStart", "最晚開始") : minutes ? t("individual.autoSubmit", "自動交卷時間") : t("endTime", "結束時間"), candidateEnd(contest)],
  ].filter(([, value]) => value && Number.isFinite(Date.parse(value)));
  return (
    <div className={styles.info}>
      <section>
        {courseName && <div className={styles.course}>{courseName}</div>}
        <div className={styles.heading}>
          <h2>{contest.name}</h2>
          <OriginalButton language={language} />
          {valid && <StudentExamStatusLabel status={status} />}
        </div>
        {description?.trim() && <MarkdownRenderer enableMath>{description}</MarkdownRenderer>}
      </section>
      <dl className={styles.details}>
        <div>
          <dt>{t("studentWorkspace.overview.info.format", "形式")}</dt>
          <dd>{coding ? t("studentWorkspace.overview.info.coding", "程式題") : t("studentWorkspace.overview.info.paper", "紙本題")}</dd>
        </div>
        {duration > 0 && (
          <div>
            <dt>{minutes ? t("individual.limit", "每人作答時間") : t("dashboard.answerTime", "作答時間")}</dt>
            <dd>{formatDuration(duration, t)}</dd>
          </div>
        )}
        {times.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <time dateTime={value}>{new Date(value).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short", hour12: false })}</time>
            </dd>
          </div>
        ))}
      </dl>
      <ExamConditions contest={contest} status={status} overview={overview} className={styles.details} />
      {rules?.trim() && (
        <section className={styles.rules}>
          <h3>{t("workspace.overview.rules")}</h3>
          <MarkdownRenderer enableMath>{rules}</MarkdownRenderer>
        </section>
      )}
      {coding && <CodingGuide />}
      {announcements.length > 0 && (
        <section className={styles.news}>
          <h3>{t("studentWorkspace.overview.sections.announcements", "公告")}</h3>
          <OverviewAnnouncements announcements={announcements} />
        </section>
      )}
      {onStartTour && (
        <button type="button" className={styles.tour} onClick={onStartTour}>
          <span>{t("studentWorkspace.replay", "重看操作導覽")}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
