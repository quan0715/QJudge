import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Close,
  FitToScreen,
  Floorplan,
  Login,
  Logout,
  QrCode,
  SendAlt,
  ShrinkScreen,
} from "@carbon/icons-react";
import { QRCodeSVG } from "@rc-component/qrcode";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";

import type { AttendancePurpose, ContestDetail } from "@/core/entities/contest.entity";
import {
  exitFullscreen,
  isFullscreen,
  requestFullscreen,
} from "@/infrastructure/browser/fullscreen";
import { getAttendanceQrToken } from "@/infrastructure/api/repositories/attendance.repository";
import { useContest } from "@/features/contest/contexts/ContestContext";
import type { AttendanceTranslate } from "@/features/contest/screens/attendance/lib/photoRequirements";
import {
  formatContestClockTime,
  formatContestCountdownDuration,
  formatContestMonthDay,
} from "@/features/contest/utils/contestTimeFormat";
import {
  getProjectionTokenRefreshDelayMs,
  type ProjectionTokenState,
} from "./lib/projectionTokenRefresh";
import SeatProjection from "./SeatProjection";
import styles from "./AttendanceProjectionScreen.module.scss";

type TokenState = ProjectionTokenState;
type ErrorState = Partial<Record<AttendancePurpose, string>>;

const ATTENDANCE_PURPOSES: AttendancePurpose[] = ["check_in", "check_out"];

function getExamWindow(contest: ContestDetail | null | undefined) {
  const start = contest?.startTime ? new Date(contest.startTime).getTime() : NaN;
  const end = contest?.endTime ? new Date(contest.endTime).getTime() : NaN;
  return {
    start: Number.isFinite(start) ? start : null,
    end: Number.isFinite(end) ? end : null,
  };
}

function getCountdown(
  contest: ContestDetail | null | undefined,
  now: number,
  tr: AttendanceTranslate,
): { label: string; value: string } {
  const { start, end } = getExamWindow(contest);
  if (start == null || end == null) {
    return {
      label: tr("attendance.projection.countdown.exam", "考試倒數"),
      value: "--:--:--",
    };
  }
  if (now < start) {
    return {
      label: tr("attendance.projection.countdown.startsIn", "距離開始"),
      value: formatContestCountdownDuration(start - now),
    };
  }
  if (now < end) {
    return {
      label: tr("attendance.projection.countdown.endsIn", "距離截止"),
      value: formatContestCountdownDuration(end - now),
    };
  }
  return {
    label: tr("attendance.projection.countdown.ended", "考試已結束"),
    value: "00:00:00",
  };
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function useProjectionTokens(contestId: string | undefined, errorFallback: string) {
  const [tokens, setTokens] = useState<TokenState>({});
  const [errors, setErrors] = useState<ErrorState>({});

  const refresh = useCallback(async () => {
    if (!contestId) return;
    const results = await Promise.allSettled(
      ATTENDANCE_PURPOSES.map(async (purpose) => ({
        purpose,
        token: await getAttendanceQrToken(contestId, purpose),
      })),
    );

    const nextTokens: TokenState = {};
    const nextErrors: ErrorState = {};
    results.forEach((result, index) => {
      const purpose = ATTENDANCE_PURPOSES[index];
      if (result.status === "fulfilled") {
        nextTokens[purpose] = result.value.token;
        return;
      }
      nextErrors[purpose] =
        result.reason instanceof Error
          ? result.reason.message
          : errorFallback;
    });

    setTokens(nextTokens);
    setErrors(nextErrors);
  }, [contestId, errorFallback]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!contestId) return undefined;
    const timer = window.setTimeout(
      () => void refresh(),
      getProjectionTokenRefreshDelayMs(tokens),
    );
    return () => window.clearTimeout(timer);
  }, [contestId, refresh, tokens]);

  return { tokens, errors };
}

function ExamStatusBlock({ contest, now }: { contest: ContestDetail; now: number }) {
  const { t, i18n } = useTranslation("contest");
  const tr = useCallback<AttendanceTranslate>(
    (key, defaultValue, values) => {
      const translated = values
        ? t(key, { defaultValue, ...values })
        : t(key, defaultValue);
      if (typeof translated === "string") return translated;
      return defaultValue.replace(/{{(\w+)}}/g, (_, name) =>
        String(values?.[name] ?? ""),
      );
    },
    [t],
  );
  const countdown = getCountdown(contest, now, tr);
  const { start, end } = getExamWindow(contest);
  const scheduled = start !== null && end !== null && end > start;
  const running = scheduled && now >= start && now < end;
  const startDate = formatContestMonthDay(start, i18n.language);
  const endDate = formatContestMonthDay(end, i18n.language);
  const clock = (time: number) => formatContestClockTime(time, i18n.language, { hour12: false });
  const position = scheduled ? Math.max(0, Math.min(100, 100 * (now - start) / (end - start))) : 0;
  const progress = Math.round(position);
  return (
    <section className={styles.status}>
      <div className={styles.exam}>
        <div className={styles.label}>
          {scheduled && startDate === endDate && <span>{startDate}</span>}
          {running ? t("attendance.projection.countdown.running", "考試進行中") : t("attendance.projection.examLabel", "考試")}
        </div>
        <h1 className={styles.title}>{contest.name}</h1>
      </div>
      <div className={styles.timer}>
        <span className={styles.label}>{countdown.label}</span>
        <time className={styles.countdown}>{countdown.value}</time>
      </div>
      {scheduled && <div className={styles.timeline}>
        <div className={styles.track} role="progressbar" aria-valuenow={progress}
          aria-label={t("attendance.projection.progressAria", "考試進度 {{progress}}%", { progress })}>
          <span style={{ width: position + "%" }} />
        </div>
        <div className={styles.markers}>
          <span>{t("attendance.projection.marker.start", "開始")} <time>{startDate !== endDate && startDate + " "}{clock(start)}</time></span>
          {position > 20 && position < 80 && (
            <span className={styles.current} style={{ left: position + "%" }}>
              {t("attendance.projection.marker.now", "現在")} <time>{clock(now)}</time>
            </span>
          )}
          <span>{t("attendance.projection.marker.end", "結束")} <time>{startDate !== endDate && endDate + " "}{clock(end)}</time></span>
        </div>
      </div>}
    </section>
  );
}

function CheckInGuideBlock() {
  const { t } = useTranslation("contest");
  const guideSteps = [
    {
      icon: QrCode,
      action: t("attendance.projection.guide.scan", "掃描 QR Code"),
    },
    {
      icon: Camera,
      action: t("attendance.projection.guide.photo", "拍攝現場照片"),
    },
    {
      icon: SendAlt,
      action: t("attendance.projection.guide.upload", "確認並上傳"),
    },
  ];
  return (
    <div className={styles.qrGuide} aria-label={t("attendance.projection.guide.ariaLabel", "簽到說明")}>
      {guideSteps.map((step) => {
        const Icon = step.icon;
        return (
          <div className={styles.qrGuideItem} key={step.action}>
            <Icon size={16} />
            <span>{step.action}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function AttendanceProjectionScreen() {
  const { t } = useTranslation("contest");
  const { contestId } = useParams();
  const { contest } = useContest();
  const [stopped, stop] = useState(false);
  if (stopped) return <main className={styles.page}>
    <div className={styles.stopped}><h1>{t("projection.stopped")}</h1></div>
  </main>;
  if (!contestId || !contest) return null;
  return <Projection key={contestId} contestId={contestId} contest={contest} onStop={() => stop(true)} />;
}

function Projection({ contest, contestId, onStop }: { contest: ContestDetail; contestId: string; onStop: () => void }) {
  const { t } = useTranslation("contest");
  const attendance = !!contest.attendanceCheckEnabled;
  const now = useNow() + (contest.serverTimeOffsetMs ?? 0);
  const { start, end } = getExamWindow(contest);
  const before = start !== null && now < start;
  const canShowSeats = before && !!contest.seatingEnabled;
  const [hideSeats, setHideSeats] = useState(false);
  // The first exam tick retires all pre-start content, including an open check-in code.
  const [qr, setQr] = useState<{ before: boolean; purpose: AttendancePurpose } | null>(null);
  const purpose = attendance && qr?.before === before ? qr.purpose : null;
  const seating = canShowSeats && !hideSeats && !purpose;
  const [fullscreenActive, setFullscreenActive] = useState(() => isFullscreen());
  const displayModes = [
    { value: "check_in", label: t("attendance.purpose.checkIn", "簽到"), icon: Login },
    { value: "check_out", label: t("attendance.purpose.checkOut", "簽退"), icon: Logout },
  ] satisfies Array<{ value: AttendancePurpose; label: string; icon: typeof Login }>;

  useEffect(() => {
    const syncFullscreen = () => setFullscreenActive(isFullscreen());
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    document.addEventListener("msfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
      document.removeEventListener("msfullscreenchange", syncFullscreen);
    };
  }, []);

  const handleFullscreenToggle = useCallback(async () => {
    const nextActive = fullscreenActive
      ? !(await exitFullscreen())
      : await requestFullscreen();
    setFullscreenActive(nextActive);
  }, [fullscreenActive]);

  const fullLabel = fullscreenActive
    ? t("attendance.projection.exitFullscreen", "退出全螢幕")
    : t("attendance.projection.enterFullscreen", "進入全螢幕");

  return (
    <main className={styles.page}>
      <FlushToolbar label={t("projection.open")}>
        <ToolbarSegment onClick={onStop}><Close />{t("projection.stop")}</ToolbarSegment>
        <ToolbarSpacer />
        {canShowSeats && (
          <ToolbarSegment selected={seating} aria-pressed={seating} onClick={() => {
            setQr(null);
            setHideSeats(seating);
          }}><Floorplan />{t("seating.projection")}</ToolbarSegment>
        )}
        {attendance && (
          <ToolbarSegment selected={!!purpose} aria-pressed={!!purpose}
            onClick={() => setQr(purpose ? null : { before, purpose: end !== null && now >= end ? "check_out" : "check_in" })}>
            <QrCode />QR Code
          </ToolbarSegment>
        )}
        {purpose && displayModes.map(({ value, label, icon: Icon }) => (
          <ToolbarSegment key={value} selected={purpose === value} aria-pressed={purpose === value}
            onClick={() => setQr({ before, purpose: value })}>
            <Icon />{label}
          </ToolbarSegment>
        ))}
        <ToolbarDivider />
        <ToolbarSegment square title={fullLabel} aria-label={fullLabel} onClick={handleFullscreenToggle}>
          {fullscreenActive ? <ShrinkScreen /> : <FitToScreen />}
        </ToolbarSegment>
      </FlushToolbar>
      <div className={styles.body} data-qr={!!purpose} data-seats={seating}>
        <ExamStatusBlock contest={contest} now={now} />
        {seating && <SeatProjection contestId={contestId} />}
        {purpose && <AttendanceCode contestId={contestId} purpose={purpose} />}
      </div>
    </main>
  );
}

function AttendanceCode({ contestId, purpose }: { contestId: string; purpose: AttendancePurpose }) {
  const { t } = useTranslation("contest");
  const { tokens, errors } = useProjectionTokens(contestId, t("attendance.projection.refreshFailed"));
  const now = useNow();
  const current = tokens[purpose];
  const token = current && Date.parse(current.expiresAt) > now ? current : undefined;
  return (
    <section className={styles.qr}>
      <h2>{purpose === "check_in" ? t("attendance.purpose.checkIn", "簽到") : t("attendance.purpose.checkOut", "簽退")}</h2>
      <div className={styles.code}>
        {token ? <QRCodeSVG value={token.qrValue} size={600} bgColor="#ffffff" fgColor="#000000" includeMargin />
          : <p role="status">{errors[purpose] || current
            ? t("attendance.projection.reloadQr", "正在重新載入 QR code")
            : t("attendance.projection.loading", "載入中")}</p>}
      </div>
      <div className={styles.manual}>
        {t("attendance.projection.manualCodeLabel", "相機無法使用時輸入代碼")}
        <strong>{token?.manualCode || "------"}</strong>
      </div>
      <CheckInGuideBlock />
    </section>
  );
}
