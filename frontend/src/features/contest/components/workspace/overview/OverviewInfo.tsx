import { useExamRehearsal } from "../../../contexts/ExamRehearsal";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Code, Document } from "@carbon/icons-react";
import { CalendarIcon as Calendar, ChevronRight, QrCode, Time } from "@popcornt/ui";
import { Button, Dialog, DialogBar, DialogBody, DialogTitle, DialogClose } from "@/shared/ui/kit";
import { CodingGuide } from "../CodingGuide";
import { ExamConditions } from "./ExamConditions";
import { getExamLockReason } from "../../../constants/eventTaxonomy";
import type { StudentExamStatus } from "../../../domain/studentExamStatus";
import { StudentExamStatusLabel } from "../../StudentExamStatusLabel";
import { QRCodeSVG } from "@rc-component/qrcode";
import type { ContestDetail } from "@/core/entities/contest.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { buildStudentLocatorQrValue } from "../../../attendance/attendanceQr";
import { examOverview, formatDuration } from "../../../domain/examOverview";
import { ExamClock } from "../StudentExamSidebar";
import StudentSeat from "./StudentSeat";
import styles from "./StudentExamPage.module.scss";

/** Before the exam: what it covers, the rules and the facts a student plans around; never what is on the paper. */
export function OverviewInfo({
  contest,
  status,
  translatedRules,
  participant,
  preparing,
  action,
}: {
  contest: ContestDetail;
  status: StudentExamStatus;
  translatedRules?: string;
  participant: boolean;
  preparing: boolean;
  action?: ReactNode;
}) {
  const { t, i18n } = useTranslation("contest");
  const { user } = useAuth();
  const [showPass, setShowPass] = useState(false);
  const overview = examOverview(contest, i18n.language);
  const { minutes, waiting, end, valid, sameDay, opening, finish, duration, coding } = overview;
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

  const name = user ? user.profile?.display_name || user.username : "";
  const rehearsal = useExamRehearsal();
  const admission = participant && contest.attendanceCheckEnabled && user?.id;

  const showSeat = preparing && participant && contest.status === "published" && contest.seatingEnabled;

  const guide = coding && (
    <details className={styles.requirements}>
      <summary>{t("codingGuide.title")}<ChevronRight size={18} aria-hidden="true" /></summary>
      <CodingGuide hideTitle />
    </details>
  );
  const rulesText = translatedRules ?? contest.rules;
  const rules = rulesText?.trim() && (
    <section className={styles.prose}>
      <h2 className={styles.heading}>{t("workspace.overview.rules", "應試規則")}</h2>
      <MarkdownRenderer enableMath className={styles.copy}>{rulesText}</MarkdownRenderer>
    </section>
  );
  const passTitle = t("studentWorkspace.overview.info.admission", "考生證");
  const pass = admission && user && (
    <>
      <div className={styles.qr} role="img" aria-label={t("studentWorkspace.overview.info.admissionQr", "考生證 QR")}>
        <QRCodeSVG value={rehearsal ? "QJudge rehearsal" : buildStudentLocatorQrValue(contest.id, user.id)} size={152} />
      </div>
      <strong className={styles.admissionName}>{name}</strong>
      {name !== user.username && <span className={styles.admissionId}>{user.username}</span>}
    </>
  );

  const resuming = contest.attendancePatrol && contest.examStatus === "paused";
  if (coding && !minutes && (preparing || resuming) && participant && (status === "upcoming" || status === "running")) {
    const assisted = !contest.attendanceCheckEnabled || contest.attendancePatrol;
    return <div className={styles.stack}>
      <div className={styles.arrival}>
        <div className={styles.arrivalMain}>
          {valid && <p>{opening} – {finish}</p>}
          {clock && <dl className={styles.remaining}>
            <dt>{clock.label}</dt>
            <dd>{clock.node}</dd>
          </dl>}
          <div className={styles.arrivalActions}>
            {action}
            {pass && <Button onClick={() => setShowPass(true)} aria-haspopup="dialog"><QrCode size={18} aria-hidden="true" />{passTitle}</Button>}
          </div>
          {pass && showPass && <Dialog open size="sm" onClose={() => setShowPass(false)}>
            <DialogBar><DialogTitle>{passTitle}</DialogTitle><DialogClose label={t("common:button.close", "關閉")} /></DialogBar>
            <DialogBody><div className={styles.pass}>{pass}</div></DialogBody>
          </Dialog>}
        </div>
        {showSeat && user?.id && <StudentSeat contestId={contest.id} userId={user.id} />}
      </div>
      <div className={styles.instructions}>
        {rules}
        <details className={styles.requirements} open={!assisted || overview.monitored || undefined}>
          <summary>{t("studentWorkspace.overview.info.title", "考試資訊")}<ChevronRight size={18} aria-hidden="true" /></summary>
          <p>{t("studentWorkspace.overview.info.coding", "程式題")}{valid && " · " + formatDuration(duration, t)}</p>
          <ExamConditions contest={contest} status={status} overview={overview} className={styles.facts} />
        </details>
        {guide}
      </div>
    </div>;
  }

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
                  {opening}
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
            <ExamConditions contest={contest} status={status} overview={overview} className={styles.facts} />
          </section>
          {rules}
          {guide}
        </div>
        <aside className={styles.infoAside}>
          {showSeat && user?.id && <StudentSeat contestId={contest.id} userId={user.id} />}
          {admission && (
            <section className={styles.admission}>
              <h2 className={styles.heading}>{passTitle}</h2>
              {pass}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
