import { useExamRehearsal } from "../../../contexts/ExamRehearsal";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Calendar, Code, Document, Locked, Maximize, Screen, Time, Timer, Unlocked, Video, VideoOff } from "@carbon/icons-react";
import { StatusIndicator } from "@/shared/ui/kit";
import { getExamLockReason } from "../../../constants/eventTaxonomy";
import type { StudentExamStatus } from "../../../domain/studentExamStatus";
import { StudentExamStatusLabel } from "../../StudentExamStatusLabel";
import { QRCodeSVG } from "@rc-component/qrcode";
import type { ContestDetail } from "@/core/entities/contest.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { buildStudentLocatorQrValue } from "../../../attendance/attendanceQr";
import { candidateEnd } from "../../../domain/individualTiming";
import { ExamClock } from "../StudentExamSidebar";
import StudentSeat from "./StudentSeat";
import styles from "./StudentExamPage.module.scss";

const DATE: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", weekday: "short" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

/** Before the exam: what it covers, the rules and the facts a student plans around; never what is on the paper. */
export function OverviewInfo({
  contest,
  status,
  participant,
  preparing,
  action,
}: {
  contest: ContestDetail;
  status: StudentExamStatus;
  participant: boolean;
  preparing: boolean;
  action?: ReactNode;
}) {
  const { t, i18n } = useTranslation("contest");
  const { user } = useAuth();
  const minutes = contest.individualDurationMinutes;
  const waiting = !!minutes && !contest.startedAt && !contest.deadlineAt;
  const start = new Date((minutes && contest.startedAt) || contest.startTime);
  const end = new Date(candidateEnd(contest));
  const valid = !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime());
  const sameDay = start.toDateString() === end.toDateString();
  const dateFormat: Intl.DateTimeFormatOptions = waiting && !sameDay ? { month: "numeric", day: "numeric" } : DATE;
  const stamp = (date: Date) => date.toLocaleString(i18n.language, { ...dateFormat, ...TIME });
  const finish = sameDay ? end.toLocaleTimeString(i18n.language, TIME) : stamp(end);
  const duration = minutes ? minutes * 60000 : end.getTime() - start.getTime();
  const coding = contest.contestType === "coding";
  const FormatIcon = coding ? Code : Document;

  // Before a personal attempt, the cutoff is a wall-clock time, not time left to answer.
  let clock = null;
  if (waiting && valid) {
    clock = {
      label: t("dashboard.answerTime", "作答時間"),
      node: <time dateTime={`PT${minutes}M`}>{minutes} <span>{t("studentWorkspace.overview.info.minutes", "分鐘")}</span></time>,
    };
  } else if (!waiting && (status === "upcoming" || status === "running" || status === "locked")) {
    clock = {
      label: status === "upcoming"
        ? t("studentWorkspace.page.startsIn", "距離開考")
        : t("studentWorkspace.page.timeLeft", "剩餘時間"),
      node: <ExamClock contest={contest} preview={false} variant="overview" />,
    };
  }

  const facts: [string, ReactNode][] = [
    [
      t("workspace.overview.conditions.monitoring", "線上監考"),
      contest.isExamMonitored
        ? <StatusIndicator icon={Video} tone="accent">{t("workspace.overview.conditions.enabled", "已啟用")}</StatusIndicator>
        : <StatusIndicator icon={VideoOff}>{t("workspace.overview.conditions.disabled", "未啟用")}</StatusIndicator>,
    ],
    [
      t("workspace.overview.conditions.fullscreen", "全螢幕作答"),
      contest.requiresFullscreen
        ? <StatusIndicator icon={Maximize} tone="warning">{t("workspace.overview.conditions.required", "必須使用")}</StatusIndicator>
        : <StatusIndicator icon={Screen} tone="success">{t("workspace.overview.conditions.optional", "不強制")}</StatusIndicator>,
    ],
    [
      t("workspace.overview.conditions.rejoin", "重新進入"),
      contest.allowMultipleJoins
        ? <StatusIndicator icon={Unlocked} tone="success">{t("workspace.overview.conditions.allowed", "允許")}</StatusIndicator>
        : <StatusIndicator icon={Locked} tone="danger">{t("workspace.overview.conditions.denied", "不允許")}</StatusIndicator>,
    ],
  ];
  if (waiting && (status === "upcoming" || status === "running")) {
    facts.push([
      t("individual.timing", "計時方式"),
      <StatusIndicator icon={Timer}>{t("individual.beforeAnswer", "開始後計時，自動交卷")}</StatusIndicator>,
    ]);
  }
  if (contest.attendanceCheckEnabled) {
    const pending = contest.attendanceStatus?.checkInStatus === "event_created";
    const checkedIn = ["photo_confirmed", "teacher_assisted"].includes(
      contest.attendanceStatus?.checkInStatus ?? "",
    );
    facts.push([
      t("studentWorkspace.overview.info.checkIn", "簽到"),
      checkedIn
        ? <StatusIndicator tone="success">{t("studentWorkspace.overview.info.checkedIn", "已簽到")}</StatusIndicator>
        : <StatusIndicator tone="warning">{pending ? t("rollCall.pending") : t("studentWorkspace.overview.info.notCheckedIn", "尚未簽到")}</StatusIndicator>,
    ]);
    if (contest.examStatus === "submitted") {
      const out = contest.attendanceStatus?.checkOutStatus;
      const done = out === "teacher_assisted" || out === "photo_confirmed";
      facts.push([
        t("studentWorkspace.overview.receipt.checkOut", "簽退"),
        <StatusIndicator tone={done ? "success" : "warning"}>
          {t(done ? "rollCall.out" : out === "event_created" ? "rollCall.pending" : "rollCall.notOut")}
        </StatusIndicator>,
      ]);
    }
  }
  const name = user ? user.profile?.display_name || user.username : "";
  const rehearsal = useExamRehearsal();
  const admission = participant && contest.attendanceCheckEnabled && user?.id;

  const showSeat = preparing && participant && contest.status === "published" && contest.seatingEnabled;

  return (
    <div className={styles.stack}>
      <div className={styles.scheduleBar}>
        <dl className={styles.schedule} data-multiday={(waiting && !sameDay) || undefined}>
          {valid && (
            <>
              <div>
                <dt>
                  <Calendar size={18} aria-hidden="true" />
                  {waiting ? t("individual.opens", "開放時間") : (
                    <span className={styles.srOnly}>{t("studentWorkspace.overview.info.time", "時間")}</span>
                  )}
                </dt>
                <dd>
                  {stamp(start)}
                  {!waiting && (
                    <>
                      {" – "}
                      {!!minutes && <span className={styles.srOnly}>{t("individual.autoSubmit", "自動交卷時間")}</span>}
                      {finish}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>
                  <Time size={18} aria-hidden="true" />
                  {waiting ? t("individual.lastStart", "最晚開始") : (
                    <span className={styles.srOnly}>
                      {minutes ? t("individual.limit", "每人作答時間") : t("studentWorkspace.overview.info.duration", "時長")}
                    </span>
                  )}
                </dt>
                <dd>{waiting ? <time dateTime={end.toISOString()}>{finish}</time> : formatDuration(duration, t)}</dd>
              </div>
            </>
          )}
          <div>
            <dt>
              <FormatIcon size={18} aria-hidden="true" />
              <span className={styles.srOnly}>{t("studentWorkspace.overview.info.format", "形式")}</span>
            </dt>
            <dd>{coding ? t("studentWorkspace.overview.info.coding", "程式題") : t("studentWorkspace.overview.info.paper", "紙本題")}</dd>
          </div>
        </dl>
        {(clock || action) && (
          <div className={styles.entry}>
            {clock && (
              <dl className={styles.countdown}>
                <dt>{clock.label}</dt>
                <dd>{clock.node}</dd>
              </dl>
            )}
            {action}
          </div>
        )}
      </div>
      {status === "locked" && (
        <div role="alert" className={styles.lockNotice}>
          <StudentExamStatusLabel status={status} />
          <div>
            <p className={styles.lockReason}>
              <span>{t("examWorkspace.students.lockReason", "鎖定原因")}</span>
              {getExamLockReason(t, contest.lockReason)}
            </p>
            <p>{t("exam.lockNextStep", "請聯絡監考老師協助解鎖。解鎖後，點選時間列右側的「恢復作答」繼續考試。")}</p>
          </div>
        </div>
      )}
      <div className={styles.infoGrid}>
        <div className={styles.instructions}>
          <section>
            <div className={styles.factsHeader}>
              <h2 className={styles.heading}>{t("studentWorkspace.overview.info.title", "考試資訊")}</h2>
              {status !== "locked" && <StudentExamStatusLabel status={status} />}
            </div>
            <dl className={styles.facts}>
              {facts.map(([term, detail]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{detail}</dd>
                </div>
              ))}
            </dl>
          </section>
          {contest.rules?.trim() && (
            <section className={styles.prose}>
              <h2 className={styles.heading}>{t("workspace.overview.rules", "應試規則")}</h2>
              <MarkdownRenderer enableMath className={styles.copy}>{contest.rules}</MarkdownRenderer>
            </section>
          )}
        </div>
        <aside className={styles.infoAside}>
          {showSeat && user?.id && <StudentSeat contestId={contest.id} userId={user.id} />}
          {admission && (
            <section className={styles.admission}>
              <h2 className={styles.heading}>{t("studentWorkspace.overview.info.admission", "考生證")}</h2>
              <div className={styles.qr} role="img" aria-label={t("studentWorkspace.overview.info.admissionQr", "考生證 QR")}>
                <QRCodeSVG value={rehearsal ? "QJudge rehearsal" : buildStudentLocatorQrValue(contest.id, user.id)} size={152} />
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
