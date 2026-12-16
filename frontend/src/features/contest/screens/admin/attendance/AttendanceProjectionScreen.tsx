import { useCallback, useEffect, useState } from "react";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { BrandLockup, Button, Grid, IconButton, LanguageSwitch, QrCode, Search, ThemeSwitch } from "@popcornt/ui";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { QRCodeSVG } from "@rc-component/qrcode";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { useQuery } from "@tanstack/react-query";
import { isContestManagerScopeRole, type ContestDetail } from "@/core/entities/contest.entity";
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
import { getProjectionTokenRefreshDelayMs } from "./lib/projectionTokenRefresh";
import SeatProjection from "./SeatProjection";
import StandingsProjection from "./StandingsProjection";
import styles from "./AttendanceProjectionScreen.module.scss";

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

const coverLines = (
  <svg className={styles.lines} viewBox="0 0 720 900" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: 36 }, (_, i) => (
      <path key={i} d={`M ${-110 + i * 22} 980 C ${680 - i * 11} ${740 - i * 8}, ${-120 + i * 27} ${120 + i * 14}, 840 ${-45 + i * 19}`} />
    ))}
  </svg>
);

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
      {coverLines}
      <div className={styles.exam}>
        <div className={styles.label}>
          {scheduled && startDate === endDate && <span>{startDate}</span>}
          {running ? t("attendance.projection.countdown.running", "考試進行中") : t("attendance.projection.examLabel", "考試")}
        </div>
        <h1 className={styles.title}>{contest.name}</h1>
      </div>
      <div className={styles.timer}>
        <span className={styles.label}>{countdown.label}</span>
        <time className={styles.countdown} data-long={countdown.value.length > 9}>{countdown.value}</time>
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

const languages = SUPPORTED_LANGUAGES.map(({ id, label }) => ({ value: id, label }));

function ProjectionPreferences() {
  const { t } = useTranslation("common");
  const { theme, setPreference } = useTheme();
  const { contentLanguage, setContentLanguage } = useContentLanguage();
  const dark = theme === "g100" || theme === "g90";
  return <>
    <LanguageSwitch size="lg" side="top" tooltipSide="top" label={t("language.title")}
      value={contentLanguage} options={languages} onChange={setContentLanguage} />
    <ThemeSwitch size="lg" tooltipSide="top" value={dark ? "dark" : "light"}
      label={t(dark ? "theme.switchToLight" : "theme.switchToDark")} onChange={setPreference} />
  </>;
}

type ProjectionPanel = { kind: "seats"; before: boolean } | { kind: "qr" | "standings" };

function Attribution() {
  return (
    <footer className={styles.brand}>
      Powered by
      <span role="img" aria-label="QJudge @Edu">
        <BrandLockup size="sm" name="QJudge" qualifier="@Edu"
          mark={<img src="/brand/qjudge-mark.svg" alt="" width={16} height={16} />} />
      </span>
    </footer>
  );
}

export default function AttendanceProjectionScreen() {
  const { contestId } = useParams();
  const { contest } = useContest();
  const { theme } = useTheme();
  const mode = theme === "g100" || theme === "g90" ? "dark" : "light";
  if (!contestId || !contest) return null;
  return (
    <main className={styles.page} data-pt-root="" data-product="edu" data-theme={mode}>
      <Projection key={contestId} contestId={contestId} contest={contest} />
      <Attribution />
    </main>
  );
}

function Projection({ contest, contestId }: { contest: ContestDetail; contestId: string }) {
  const { t } = useTranslation("contest");
  const attendance = contest.attendanceCheckEnabled && !contest.attendanceProctorOnly;
  const now = useNow() + (contest.serverTimeOffsetMs ?? 0);
  const { start } = getExamWindow(contest);
  const before = start !== null && now < start;
  const [panel, setPanel] = useState<ProjectionPanel>();
  // Keep the projected content unchanged until a search result is selected.
  const [searchPhase, setSearchPhase] = useState<boolean>();
  // Clear names at the opening bell without interrupting late check-ins.
  const seats = !!contest.seatingEnabled && panel?.kind === "seats" && panel.before === before;
  const qr = !!attendance && panel?.kind === "qr";
  const canProjectStandings = contest.contestType === "coding" && !contest.individualDurationMinutes
    && contest.scoreboardVisibleDuringContest && isContestManagerScopeRole(contest.currentUserRole);
  const standings = canProjectStandings && panel?.kind === "standings";
  const canSearch = contest.seatingEnabled && !standings;
  const searching = !!canSearch && searchPhase === before;
  const searchLabel = t("projection.search");
  const seatLabel = t("seating.projection");
  const openSearch = useCallback(() => setSearchPhase(before), [before]);
  const closeSearch = useCallback(() => setSearchPhase(undefined), []);
  useEffect(() => {
    if (!canSearch) return;
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.isComposing && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [canSearch, openSearch]);

  const [fullscreenActive, setFullscreenActive] = useState(() => isFullscreen());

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
    <>
      <div className={styles.body} data-panel={seats ? "seats" : qr ? "qr" : standings ? "standings" : "clock"}>
        {!seats && <ExamStatusBlock contest={contest} now={now} />}
        {contest.seatingEnabled && <SeatProjection contestId={contestId} active={seats}
          searching={searching} closeSearch={closeSearch} showSeats={() => setPanel({ kind: "seats", before })} />}
        {standings && <StandingsProjection contestId={contestId} />}
        {qr && <AttendanceCode contestId={contestId} offset={contest.serverTimeOffsetMs ?? 0} />}
      </div>
      <div className={styles.actions}>
        {canSearch && (
          <IconButton size="lg" label={searchLabel} tooltipSide="top" tooltip={!searching}
            aria-keyshortcuts="Meta+k Control+k" aria-haspopup="dialog" onClick={openSearch}>
            <Search size={20} aria-hidden="true" />
          </IconButton>
        )}
        {contest.seatingEnabled && (
          <IconButton size="lg" label={seatLabel} tooltipSide="top" tooltip={!searching} aria-pressed={seats}
            onClick={() => setPanel(seats ? undefined : { kind: "seats", before })}>
            <Grid size={20} aria-hidden="true" />
          </IconButton>
        )}
        {attendance && (
          <IconButton size="lg" label="QR Code" tooltipSide="top" tooltip={searching ? false : t("seating.projectionQr")} aria-pressed={qr}
            onClick={() => setPanel(qr ? undefined : { kind: "qr" })}>
            <QrCode size={20} aria-hidden="true" />
          </IconButton>
        )}
        {canProjectStandings && (
          <Button kind="ghost" size="sm" aria-pressed={!!standings}
            onClick={() => { closeSearch(); setPanel(standings ? undefined : { kind: "standings" }); }}>
            {t("workspace.standings.title", "排行榜")}
          </Button>
        )}
        <ProjectionPreferences />
        <Button kind="ghost" size="sm" onClick={handleFullscreenToggle}>{fullLabel}</Button>
      </div>
    </>
  );
}

function AttendanceCode({ contestId, offset }: { contestId: string; offset: number }) {
  const { t } = useTranslation("contest");
  const { data: current, isError } = useQuery({
    queryKey: ["attendanceProjection", contestId],
    queryFn: () => getAttendanceQrToken(contestId),
    refetchInterval: ({ state }) => state.data
      ? getProjectionTokenRefreshDelayMs(state.data, Date.now() + offset) : 3000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  const now = useNow() + offset;
  const token = current && Date.parse(current.expiresAt) > now ? current : undefined;
  return (
    <section className={styles.qr}>
      <h2>{t("rollCall.title", "簽到／簽退")}</h2>
      <div className={styles.code}>
        {token ? <QRCodeSVG value={token.qrValue} size={600} bgColor="#ffffff" fgColor="#000000" includeMargin />
          : <p role="status">{isError || current
            ? t("attendance.projection.reloadQr", "正在重新載入 QR code")
            : t("attendance.projection.loading", "載入中")}</p>}
      </div>
      <div className={styles.manual}>
        {t("attendance.projection.manualCodeLabel", "相機無法使用時輸入代碼")}
        <strong>{token?.manualCode || "------"}</strong>
      </div>
    </section>
  );
}
