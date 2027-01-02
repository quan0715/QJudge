import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestType } from "@/core/entities/contest.entity";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "@/features/contest/domain/examPublishConfig";
import { shiftMinutes } from "@/features/contest/domain/individualTiming";
import { FLEXIBLE_WINDOW_MINUTES, ScheduleEditor } from "@/features/contest/components/schedule/ScheduleEditor";
import { createClassroomContest } from "@/infrastructure/api/repositories/classroom.repository";
import { PersonalLength } from "@/features/contest/components/schedule/ExamLengthChoices";
import {
  ChevronLeft,
  CheckmarkFilled,
  ArrowRight,
  CalendarIcon,
  Time,
  Button,
  DialogAction,
  DialogCancel,
  Switch,
} from "@/shared/ui/kit";
import { CreationDrawer } from "./CreationDrawer";
import { ExamFormatIcon } from "./ExamFormatIcon";
import { CreationCard, ExamFormatPreview, ExamTimingPreview } from "./CreationPreview";
import styles from "./CreateContestModal.module.scss";

interface CreateContestModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (contestId?: string) => void;
  classroomId: string;
}

const steps = ["format", "timing", "details"] as const;
type Step = typeof steps[number];
type ScheduleWindow = { start: string; end: string };

/** From the next whole hour today, for the given minutes: the timing step opens on today, ready to change. */
function fromNextHour(minutes: number): ScheduleWindow {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + minutes * 60_000);
  return { start: toLocalDateTimeInput(start.toISOString()), end: toLocalDateTimeInput(end.toISOString()) };
}

/** A sitting lasts ninety minutes; a flexible window stays open a week. */
const todayWindows = () => ({ sync: fromNextHour(90), async: fromNextHour(FLEXIBLE_WINDOW_MINUTES) });

export default function CreateContestModal({ open, onClose, onCreated, classroomId }: CreateContestModalProps) {
  const { t, i18n } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { t: room } = useTranslation("classroom");
  const [requestedStep, setStep] = useState<Step>("format");
  const [timePending, setTimePending] = useState(false);
  const step = requestedStep === "details" && timePending ? "timing" : requestedStep;
  const [replay, setReplay] = useState(0);
  const [type, setType] = useState<ContestType | null>(null);
  const [codingMode, setCodingMode] = useState<"sync" | "async" | null>(null);
  const [windows, setWindows] = useState<Partial<Record<"sync" | "async", ScheduleWindow>>>({});
  const [today, setToday] = useState(todayWindows);
  const [minutes, setMinutes] = useState<number | null>(120);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [monitoring, setMonitoring] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Written exams always use the shared schedule, even after going back from a flexible coding exam.
  const mode = type === "paper_exam" ? "sync" : codingMode;
  const individual = mode === "async";
  const validDuration = minutes !== null && Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 2147483647;
  const slot = mode ? windows[mode] ?? today[mode] : undefined;
  const start = fromLocalDateTimeInput(slot?.start ?? "");
  const cutoff = fromLocalDateTimeInput(slot?.end ?? "");
  const validWindow = !!start && !!cutoff && Date.parse(start) < Date.parse(cutoff);
  const validMode = !individual || validDuration;
  const canCreate = !!type && validMode && validWindow && !!name.trim() && !loading;
  const duration = individual && validDuration
    ? t("individual.duration", "每人 {{minutes}} 分鐘", { minutes })
    : undefined;
  const stepIndex = steps.indexOf(step);
  const labels = [
    t("createModal.formatStep", "測驗類型"),
    t("createModal.timingStep", "考試時間"),
    t("createModal.detailsStep", "考試資訊設定"),
  ];
  const range = validWindow
    ? new Intl.DateTimeFormat(i18n.language, {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatRange(new Date(start), new Date(cutoff))
    : "";
  const schedule = individual ? t("createModal.entryWindow", "入場時段 · {{range}}", { range }) : range;

  const handleClose = () => {
    setStep("format");
    setType(null);
    setCodingMode(null);
    setMinutes(120);
    setWindows({});
    setToday(todayWindows());
    setName("");
    setDescription("");
    setMonitoring(false);
    setError("");
    onClose();
  };

  const handleSubmit = async () => {
    if (!canCreate) return;
    setLoading(true);
    setError("");
    try {
      const created = await createClassroomContest(classroomId, {
        name: name.trim(),
        description: description.trim(),
        contest_type: type,
        // For flexible exams the visible cutoff is the last start, not the end of the last sitting.
        start_time: start,
        end_time: individual && validDuration ? shiftMinutes(cutoff, minutes) : cutoff,
        ...(individual && validDuration && { individual_duration_minutes: minutes }),
        cheat_detection_enabled: monitoring,
        results_published: false,
      });
      onCreated(created.contestId);
      handleClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("error.createFailed"));
    } finally {
      setLoading(false);
    }
  };

  const goTo = (target: Step) => {
    setError("");
    setStep(target);
  };

  // Both steps size their cards from the same two captions, including translated lines that wrap.
  const optionCopy = (column: number) => {
    const format = column === 0 ? "typeExam" : "typeCoding";
    const timing = column === 0 ? "sync" : "async";
    return (
      <span className={styles.captions}>
        <span className={styles.copy} aria-hidden={step !== "format"}>
          <span>{t(`createModal.${format}`)}</span>
          <span>{t(`createModal.${format}Desc`)}</span>
        </span>
        <span className={styles.copy} aria-hidden={step !== "timing"}>
          <span>{t(`createModal.${timing}`)}</span>
          <span>{t(`createModal.${timing}Timing`)}</span>
        </span>
      </span>
    );
  };

  return (
    <CreationDrawer
      open={open}
      onClose={handleClose}
      busy={loading}
      testId="create-contest-modal"
      label={room("classroomPage.createExam", "建立考試")}
      heading={labels[stepIndex]}
      progress={
        <ol className={styles.progress} aria-label={t("createModal.progress", "建立進度")}>
          {steps.map((key, index) => {
            const previous = index < stepIndex;
            return (
              <li key={key} aria-current={index === stepIndex ? "step" : undefined}>
                {previous ? (
                  <Button
                    kind="ghost"
                    size="sm"
                    disabled={loading}
                    aria-label={labels[index]}
                    onClick={() => goTo(key)}
                  />
                ) : <span className={styles.visuallyHidden}>{labels[index]}</span>}
              </li>
            );
          })}
        </ol>
      }
      actions={
        <>
          <DialogCancel disabled={loading} onClick={() => step === "format" ? handleClose() : goTo(steps[stepIndex - 1])}>
            {step !== "format" && <ChevronLeft size={16} aria-hidden="true" />}
            {step === "format" ? tc("button.cancel") : tc("button.back", "返回")}
          </DialogCancel>
          {step === "details" ? (
            <DialogAction key="create" type="submit" form="create-contest" disabled={!canCreate} trailingIcon={<ArrowRight />}>
              {tc("button.create")}
            </DialogAction>
          ) : (
            <DialogAction
              key="next"
              disabled={step === "format" ? !type : !validMode || !validWindow}
              trailingIcon={<ArrowRight />}
              onClick={() => step === "format" ? goTo("timing") : goTo("details")}
            >
              {t("createModal.next", "下一步")}
            </DialogAction>
          )}
        </>
      }
    >
      {step === "format" && (
        <>
          <p className={styles.typeNote}>
            {t("createModal.typeNote", "建立後無法更換測驗類型，其他設定可再調整。")}
          </p>
          <div className={styles.options}>
            {(["paper_exam", "coding"] as const).map((format, index) => (
              <Button
                kind="ghost"
                key={format}
                data-testid={`create-contest-type-${format === "paper_exam" ? "exam" : "coding"}`}
                className={styles.option}
                aria-pressed={type === format}
                onClick={() => { setType(format); setReplay((n) => n + 1); }}
              >
                <span className={styles.optionContent}>
                  <ExamFormatIcon type={format} size={24} />
                  {optionCopy(index)}
                </span>
              </Button>
            ))}
            {type && (
              <span aria-hidden="true" className={styles.marker} data-second={type === "coding"}>
                <CheckmarkFilled size={18} />
              </span>
            )}
          </div>
          {type && <ExamFormatPreview key={replay} type={type} />}
        </>
      )}
      {step === "timing" && (
        <>
          {type === "coding" && (
            <div className={styles.options}>
              {(["sync", "async"] as const).map((key, index) => (
                <Button
                  key={key}
                  kind="ghost"
                  data-testid={`create-contest-${key}`}
                  className={styles.option}
                  aria-pressed={mode === key}
                  onClick={() => { setCodingMode(key); setReplay((n) => n + 1); }}
                >
                  <span className={styles.optionContent}>
                    {key === "sync" ? <CalendarIcon size={24} className={styles.icon} /> : <Time size={24} className={styles.icon} />}
                    {optionCopy(index)}
                  </span>
                </Button>
              ))}
              {mode && (
                <span aria-hidden="true" className={styles.marker} data-second={mode === "async"}>
                  <CheckmarkFilled size={18} />
                </span>
              )}
            </div>
          )}
          {mode && type === "coding" && validMode && (
            <ExamTimingPreview
              key={replay}
              start={validWindow ? start : null}
              cutoff={validWindow ? cutoff : null}
              minutes={individual && validDuration ? minutes : undefined}
            />
          )}
          {mode && (
            <div className={styles.schedule}>
              <ScheduleEditor
                key={mode}
                individual={individual}
                personalMinutes={individual && validDuration ? minutes : null}
                checkPast
                startInput={slot?.start ?? ""}
                endInput={slot?.end ?? ""}
                invalid={!!slot && !validWindow}
                onTimePendingChange={setTimePending}
                onWindow={(start, end) => setWindows((current) => ({ ...current, [mode]: { start, end } }))}
              />
            </div>
          )}
          {individual && (
            <div className={styles.duration}>
              <p>{t("individual.limit", "每人作答時間")}</p>
              <PersonalLength value={minutes} onPick={setMinutes} onDraft={setMinutes} />
              {!validDuration && <p role="alert">{t("createModal.invalidMinutes")}</p>}
            </div>
          )}
        </>
      )}
      {step === "details" && type && (
        <form
          id="create-contest"
          inert={loading}
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <CreationCard
            type={type}
            schedule={schedule}
            duration={duration}
            nameLabel={t("createModal.contestName", "考試名稱")}
            name={name}
            onNameChange={(value) => { setName(value); setError(""); }}
            description={description}
            onDescriptionChange={setDescription}
          >
            <div className={styles.switchRow}>
              <span id="contest-exam-mode-label">{t("createModal.monitoring", "啟用監考")}</span>
              <Switch
                id="contest-exam-mode"
                labelledBy="contest-exam-mode-label"
                checked={monitoring}
                onChange={setMonitoring}
              />
            </div>
          </CreationCard>
          {error && <p role="alert" className={styles.error}>{error}</p>}
        </form>
      )}
    </CreationDrawer>
  );
}
