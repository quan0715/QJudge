import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "@rc-component/qrcode";
import type { ContestDetail } from "@/core/entities/contest.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { buildStudentLocatorQrValue } from "../../../attendance/attendanceQr";
import { candidateEnd } from "../../../domain/individualTiming";
import styles from "./StudentExamPage.module.scss";

const DATE: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", weekday: "short" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

/** Before the exam: what it covers, the rules and the facts a student plans around; never what is on the paper. */
export function OverviewInfo({
  contest,
  participant,
  clock,
}: {
  contest: ContestDetail;
  participant: boolean;
  /** The countdown that leads the schedule while the exam is still ahead or running. */
  clock?: { label: string; node: ReactNode };
}) {
  const { t, i18n } = useTranslation("contest");
  const { user } = useAuth();
  const minutes = contest.individualDurationMinutes;
  const personal = minutes && (contest.startedAt || contest.deadlineAt);
  const start = new Date((minutes && contest.startedAt) || contest.startTime);
  const end = new Date(candidateEnd(contest));
  const valid = !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime());
  const yes = t("studentWorkspace.overview.info.yes", "是");
  const no = t("studentWorkspace.overview.info.no", "否");
  // When it happens leads in large type; the rules a student plans around follow in the list.
  const stamp = (date: Date) => date.toLocaleString(i18n.language, { ...DATE, ...TIME });
  const schedule: [string, string][] = [];
  if (valid && minutes) {
    schedule.push(
      [personal ? t("startTime", "開始時間") : t("individual.opens", "開放時間"), stamp(start)],
      [personal ? t("individual.autoSubmit", "自動交卷時間") : t("individual.lastStart", "最晚開始"), stamp(end)],
      [t("individual.limit", "每人作答時間"), formatDuration(minutes * 60000, t)],
    );
  } else if (valid) {
    schedule.push(
      [t("studentWorkspace.overview.info.date", "日期"), start.toLocaleDateString(i18n.language, DATE)],
      [
        t("studentWorkspace.overview.info.time", "時間"),
        start.toLocaleTimeString(i18n.language, TIME) + " – " + end.toLocaleTimeString(i18n.language, TIME),
      ],
      [t("studentWorkspace.overview.info.duration", "時長"), formatDuration(end.getTime() - start.getTime(), t)],
    );
  }
  const facts: [string, string][] = [];
  facts.push(
    [
      t("studentWorkspace.overview.info.format", "形式"),
      contest.contestType === "coding"
        ? t("studentWorkspace.overview.info.coding", "程式題")
        : t("studentWorkspace.overview.info.paper", "紙本題"),
    ],
    [t("studentWorkspace.overview.info.monitoring", "監考"), contest.isExamMonitored ? yes : no],
    [t("studentWorkspace.overview.info.fullscreen", "全螢幕作答"), contest.requiresFullscreen ? yes : no],
    [t("studentWorkspace.overview.info.rejoin", "可重新進入"), contest.allowMultipleJoins ? yes : no],
  );
  if (contest.attendanceCheckEnabled) {
    const checkedIn = ["photo_confirmed", "teacher_assisted", "event_created"].includes(
      contest.attendanceStatus?.checkInStatus ?? "",
    );
    facts.push([
      t("studentWorkspace.overview.info.checkIn", "簽到"),
      checkedIn
        ? t("studentWorkspace.overview.info.checkedIn", "已簽到")
        : t("studentWorkspace.overview.info.notCheckedIn", "尚未簽到"),
    ]);
  }
  const name = user ? user.profile?.display_name || user.username : "";
  const admission = participant && contest.attendanceCheckEnabled && user?.id;

  const notes = Boolean(contest.description?.trim() || contest.rules?.trim());

  return (
    <div className={styles.stack}>
      {(schedule.length > 0 || clock) && (
        <dl className={styles.schedule} data-individual={!!minutes || undefined}>
          {clock && (
            <div data-clock="">
              <dt>{clock.label}</dt>
              <dd>{clock.node}</dd>
            </div>
          )}
          {schedule.map(([term, detail]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
        </dl>
      )}
      {minutes && !personal && contest.examStatus !== "submitted" && (
        <p>{t("individual.beforeAnswer", "開始作答後才計時，時間到自動交卷。")}</p>
      )}
      {/* Without notes the facts lead instead of leaving an empty column. */}
      <div className={styles.infoGrid} data-notes={notes || undefined}>
        {notes && (
          <section className={styles.prose}>
            {contest.description?.trim() && <MarkdownRenderer enableMath>{contest.description}</MarkdownRenderer>}
            {contest.rules?.trim() && (
              <>
                <h3 className={styles.heading}>{t("workspace.overview.rules", "應試規則")}</h3>
                <MarkdownRenderer enableMath>{contest.rules}</MarkdownRenderer>
              </>
            )}
          </section>
        )}
        <aside className={styles.infoAside}>
          <section>
            <h3 className={styles.heading}>{t("studentWorkspace.overview.info.title", "考試資訊")}</h3>
            <dl className={styles.facts}>
              {facts.map(([term, detail]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{detail}</dd>
                </div>
              ))}
            </dl>
          </section>
          {admission && (
            <section className={styles.admission}>
              <h3 className={styles.heading}>{t("studentWorkspace.overview.info.admission", "考生證")}</h3>
              <div className={styles.qr} role="img" aria-label={t("studentWorkspace.overview.info.admissionQr", "考生證 QR")}>
                <QRCodeSVG value={buildStudentLocatorQrValue(contest.id, user.id)} size={152} />
              </div>
              <strong className={styles.admissionName}>{name}</strong>
              {name !== user.username && <span className={styles.admissionId}>{user.username}</span>}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function formatDuration(ms: number, t: (key: string, fallback: string) => string) {
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = hours > 0 ? hours + " " + t("studentWorkspace.overview.info.hours", "小時") : "";
  const m = rest > 0 ? rest + " " + t("studentWorkspace.overview.info.minutes", "分鐘") : "";
  return [h, m].filter(Boolean).join(" ") || "0 " + t("studentWorkspace.overview.info.minutes", "分鐘");
}
