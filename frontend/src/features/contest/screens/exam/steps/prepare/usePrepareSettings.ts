import { shiftMinutes } from "../../../../domain/individualTiming";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { AttendancePhotoPolicy, ContestDetail } from "@/core/entities/contest.entity";
import { useFieldAutoSave } from "@/shared/hooks/useFieldAutoSave";
import type { ContestUpdatePayload } from "@/core/ports/contest.repository";
import { getContestSettingsBackPath } from "@/features/contest/domain/contestAdminPaths";
import {
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
} from "@/features/contest/domain/examPublishConfig";
import { deleteContest, updateContest } from "@/infrastructure/api/repositories";
import { useConfirmModal } from "@/shared/ui/modal";
import { useContest, useContestAdmin } from "../../../../contexts";
import { useExamPublishWarning } from "../../../../hooks/useExamPublishWarning";
import { buildAdminPreparationOverview } from "../../../admin/panels/adminOverviewDashboard.model";
import { useExamBeforeLeave } from "../../ExamWorkspaceSlots";
import { canUnpublish, formatStartLine } from "./prepareModel";

export interface PublishDraft {
  name: string;
  description: string;
  rules: string;
  startTime: string;
  endTime: string;
  individualDurationMinutes?: number;
  seatingEnabled: boolean;
  attendanceCheckEnabled: boolean;
  attendancePhotoPolicy: AttendancePhotoPolicy;
  cheatDetectionEnabled: boolean;
  webcamRequired: boolean;
  allowMultipleJoins: boolean;
  scoreboardVisibleDuringContest: boolean;
  expandQuestionNumbers: boolean;
}

function toDraft(contest: ContestDetail): PublishDraft {
  return {
    name: contest.name || "",
    description: contest.description || "",
    rules: contest.rules || "",
    startTime: contest.startTime || "",
    endTime: contest.individualDurationMinutes ? shiftMinutes(contest.endTime, -contest.individualDurationMinutes) : contest.endTime || "",
    individualDurationMinutes: contest.individualDurationMinutes ?? undefined,
    seatingEnabled: contest.seatingEnabled ?? false,
    attendanceCheckEnabled: contest.attendanceCheckEnabled ?? false,
    attendancePhotoPolicy: contest.attendancePhotoPolicy ?? "room",
    cheatDetectionEnabled: contest.cheatDetectionEnabled ?? false,
    webcamRequired: contest.webcamRequired ?? false,
    allowMultipleJoins: contest.allowMultipleJoins ?? false,
    scoreboardVisibleDuringContest: contest.scoreboardVisibleDuringContest ?? false,
    expandQuestionNumbers: contest.expandQuestionNumbers ?? false,
  };
}

/** The exam's settings as the teacher edits them on the prepare page: a local draft, autosaved field by field, plus publishing and deleting. */
export function usePrepareSettings(contest: ContestDetail | null | undefined) {
  const { t, i18n } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
  const { refreshContest } = useContest();
  const { participants } = useContestAdmin();
  const { confirm, modalProps } = useConfirmModal();
  const loadWarning = useExamPublishWarning(contest?.id, contest?.contestType);

  const [draftState, setDraftState] = useState<{ contestId: string; draft: PublishDraft } | null>(
    () => (contest ? { contestId: contest.id, draft: toDraft(contest) } : null),
  );
  if (contest && (!draftState || draftState.contestId !== contest.id)) {
    setDraftState({ contestId: contest.id, draft: toDraft(contest) });
  }
  const draft = draftState?.draft ?? (contest ? toDraft(contest) : null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startInput, setStartInput] = useState(() => (contest ? toLocalDateTimeInput(contest.startTime) : ""));
  const [endInput, setEndInput] = useState(() => (contest ? toLocalDateTimeInput(toDraft(contest).endTime) : ""));
  const [syncedInputId, setSyncedInputId] = useState(contest?.id ?? "");
  if (contest && contest.id !== syncedInputId) {
    setSyncedInputId(contest.id);
    setStartInput(toLocalDateTimeInput(contest.startTime));
    setEndInput(toLocalDateTimeInput(toDraft(contest).endTime));
  }

  const contestId = contest?.id ?? "";
  const autoSave = useFieldAutoSave({
    target: contestId,
    write: (field, value) => updateContest(contestId,
      (field === "schedule" ? value : { [field]: value }) as ContestUpdatePayload,
    ),
    debounceMs: 900,
    onSaveSuccess: (field) => {
      if (["name", "schedule", "startTime", "endTime", "expandQuestionNumbers", "seatingEnabled"].includes(field)) {
        void refreshContest();
      }
    },
  });

  const flush = useCallback(async () => {
    if (!(await autoSave.flushPending())) {
      throw new Error(t("examWorkspace.saveFailed"));
    }
  }, [autoSave, t]);

  useExamBeforeLeave(flush);

  const patchDraft = (patch: Partial<PublishDraft>) => {
    if (!contest) return;
    setDraftState((prev) =>
      prev
        ? { ...prev, draft: { ...prev.draft, ...patch } }
        : { contestId: contest.id, draft: { ...toDraft(contest), ...patch } },
    );
  };

  const updateField = <K extends keyof PublishDraft>(field: K, value: PublishDraft[K], immediate = false) => {
    setError("");
    patchDraft({ [field]: value } as Partial<PublishDraft>);
    if (immediate) {
      void autoSave.saveField(field, value);
    } else {
      autoSave.debouncedSaveField(field, value);
    }
  };


  /** Saves a new window as one change, so moving it never leaves the start after the old end. */
  const saveWindow = async (next: { startTime: string; endTime: string }, minutes = draft?.individualDurationMinutes) => {
    if (!contest) return;
    setError("");
    patchDraft({ ...next, individualDurationMinutes: minutes });
    setStartInput(toLocalDateTimeInput(next.startTime));
    setEndInput(toLocalDateTimeInput(next.endTime));
    await autoSave.saveField("schedule", minutes ? {
      individualDurationMinutes: minutes,
      ...(next.endTime && { startTime: next.startTime, endTime: shiftMinutes(next.endTime, minutes) }),
    } : next);
  };

  const changeTiming = async (minutes: number | null) => {
    if (!contest?.permissions?.canChangeTiming || busy) return;
    setBusy(true);
    setError("");
    try {
      await flush();
      // The server keeps the visible cutoff and recalculates the last possible finish.
      const saved = await updateContest(contest.id, { individualDurationMinutes: minutes });
      const endTime = minutes ? shiftMinutes(saved.endTime, -minutes) : saved.endTime;
      patchDraft({ startTime: saved.startTime, endTime, individualDurationMinutes: minutes ?? undefined });
      setStartInput(toLocalDateTimeInput(saved.startTime));
      setEndInput(toLocalDateTimeInput(endTime));
    } catch {
      setError(t("individual.changeFailed", "時間安排變更失敗，請重新確認考試狀態。"));
    } finally {
      setBusy(false);
      void refreshContest();
    }
  };

  const changeWindow = async (startRaw: string, endRaw: string) => {
    const startTime = fromLocalDateTimeInput(startRaw);
    const endTime = fromLocalDateTimeInput(endRaw);
    if (startTime && endTime) await saveWindow({ startTime, endTime });
  };

  const toggleCheatDetection = (checked: boolean) => {
    if (!checked && draft?.webcamRequired) {
      setError("");
      patchDraft({ cheatDetectionEnabled: false, webcamRequired: false });
      void autoSave.saveField("cheatDetectionEnabled", false);
      void autoSave.saveField("webcamRequired", false);
    } else {
      updateField("cheatDetectionEnabled", checked, true);
    }
  };

  /** Publishes a draft or retracts an early publish, after the teacher confirms; resolves to the new status, or null when nothing changed. */
  const toggleStatus = async (): Promise<"published" | "draft" | null> => {
    if (!contest || !draft || busy || !contest.permissions?.canToggleStatus) return null;
    const isDraft = contest.status === "draft";
    // The page may have sat open past the saved start; once students can sit the exam it stays published.
    const started = () => !isDraft && !canUnpublish(contest.status, contest.startTime, Date.now());
    const refuseStarted = () => setError(t("examWorkspace.prepare.path.unpublishStarted", "考試已開始，不能取消發布"));
    if (started()) {
      refuseStarted();
      return null;
    }
    setBusy(true);
    setError("");
    try {
      await flush();
      if (isDraft) {
        const readiness = buildAdminPreparationOverview({
          contest: { ...contest, startTime: draft.startTime, endTime: draft.endTime },
          participants,
        });
        if (!readiness.canPublish) {
          setError(t("adminOverview.preparation.blockedBySchedule"));
          return null;
        }
        // Each publish is confirmed once: by a warning when there is one, otherwise by a plain confirmation.
        let asked = false;
        if (!readiness.checklist.some((item) => item.key === "problems" && item.level === "done")) {
          const proceed = await confirm({
            title: t("examWorkspace.publish.emptyTitle"),
            body: t("adminOverview.preparation.confirm.publishWithoutProblemsBody"),
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          });
          if (!proceed) return null;
          asked = true;
        }
        const warning = await loadWarning();
        if (warning) {
          if (!(await confirm({
            title: t("settings.publishCheck.title"),
            body: warning,
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          }))) return null;
          asked = true;
        }
        if (!asked && !(await confirm({
          title: t("examWorkspace.prepare.publishConfirm.title", "發布考試？"),
          body: t("examWorkspace.prepare.publishConfirm.body", "學生會在 {{start}} 開始作答。", { start: formatStartLine(draft.startTime, i18n.language) }),
          confirmLabel: t("examWorkspace.prepare.publishConfirm.confirm", "發布"),
          cancelLabel: tc("button.cancel"),
        }))) return null;
      } else if (
        !(await confirm({
          title: t("examWorkspace.publish.retractTitle"),
          body: t("examWorkspace.publish.retractBody"),
          confirmLabel: t("examWorkspace.publish.retract"),
          cancelLabel: tc("button.cancel"),
          danger: true,
        }))
      ) {
        return null;
      } else if (started()) {
        // The start may have passed while the dialog was open.
        refuseStarted();
        return null;
      }
      const next = isDraft ? "published" as const : "draft" as const;
      await updateContest(contest.id, { status: next });
      await refreshContest();
      return next;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("adminOverview.actions.publishContestFailed"));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const deleteExam = async () => {
    if (!contest) return;
    const confirmed = await confirm({
      title: t("settings.confirmDelete"),
      confirmLabel: tc("button.delete"),
      cancelLabel: tc("button.cancel"),
      danger: true,
    });
    if (!confirmed) return;
    await deleteContest(contest.id);
    navigate(getContestSettingsBackPath(contest.id, contest.boundClassroomId));
  };

  const erroredFields = Object.entries(autoSave.fieldStates)
    .filter(([, state]) => state.status === "error")
    .map(([field]) => field);

  const saveStatus: "saving" | "saved" | null =
    autoSave.globalStatus === "saving" ? "saving" : autoSave.globalStatus === "saved" ? "saved" : null;

  return {
    draft,
    startInput,
    endInput,
    saveStatus,
    erroredFields,
    retryErrored: () => erroredFields.forEach((field) => autoSave.retrySave(field)),
    error: error || autoSave.fieldStates.schedule?.error,
    busy,
    updateField,
    changeWindow,
    changeTiming,
    changeMinutes: (minutes: number) => draft && saveWindow({ startTime: draft.startTime, endTime: draft.endTime }, minutes),
    toggleCheatDetection,
    toggleStatus,
    deleteExam,
    flush,
    confirmModalProps: modalProps,
  };
}

export type PrepareSettings = ReturnType<typeof usePrepareSettings>;
