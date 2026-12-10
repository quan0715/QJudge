import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { AttendancePhotoPolicy, ContestDetail } from "@/core/entities/contest.entity";
import { useExamAutoSave } from "@/features/contest/components/admin/examEditor/hooks/useExamAutoSave";
import { getContestSettingsBackPath } from "@/features/contest/domain/contestAdminPaths";
import {
  addDurationToStart,
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
} from "@/features/contest/domain/examPublishConfig";
import { deleteContest, updateContest } from "@/infrastructure/api/repositories";
import { useConfirmModal } from "@/shared/ui/modal";
import { useContest, useContestAdmin } from "../../../../contexts";
import { useExamPublishWarning } from "../../../../hooks/useExamPublishWarning";
import { buildAdminPreparationOverview } from "../../../admin/panels/adminOverviewDashboard.model";
import { useExamBeforeLeave } from "../../ExamWorkspaceSlots";
import { canUnpublish } from "./prepareModel";

export interface PublishDraft {
  name: string;
  description: string;
  rules: string;
  startTime: string;
  endTime: string;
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
    endTime: contest.endTime || "",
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
  const { t } = useTranslation("contest");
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

  const [batchSaved, setBatchSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startInput, setStartInput] = useState(() => (contest ? toLocalDateTimeInput(contest.startTime) : ""));
  const [endInput, setEndInput] = useState(() => (contest ? toLocalDateTimeInput(contest.endTime) : ""));
  const [syncedInputId, setSyncedInputId] = useState(contest?.id ?? "");
  if (contest && contest.id !== syncedInputId) {
    setSyncedInputId(contest.id);
    setStartInput(toLocalDateTimeInput(contest.startTime));
    setEndInput(toLocalDateTimeInput(contest.endTime));
  }

  const contestId = contest?.id ?? "";
  const autoSave = useExamAutoSave({
    contestId,
    debounceMs: 900,
    onSaveSuccess: (field) => {
      if (["name", "startTime", "endTime", "expandQuestionNumbers"].includes(field)) {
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
    setBatchSaved(false);
    patchDraft({ [field]: value } as Partial<PublishDraft>);
    if (immediate) {
      void autoSave.saveField(field, value);
    } else {
      autoSave.debouncedSaveField(field, value);
    }
  };

  const changeSchedule = (field: "startTime" | "endTime", raw: string) => {
    if (field === "startTime") setStartInput(raw);
    else setEndInput(raw);
    const iso = fromLocalDateTimeInput(raw);
    if (iso) updateField(field, iso);
  };

  /** Saves a new window as one change, so moving it never leaves the start after the old end. */
  const saveWindow = async (next: { startTime: string; endTime: string }) => {
    if (!contest) return;
    setError("");
    setBatchSaved(false);
    patchDraft(next);
    setStartInput(toLocalDateTimeInput(next.startTime));
    setEndInput(toLocalDateTimeInput(next.endTime));
    try {
      await autoSave.flushPending();
      await updateContest(contest.id, next);
      setBatchSaved(true);
      await refreshContest();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("examWorkspace.saveFailed", "儲存失敗"));
    }
  };

  const applyQuickDuration = async (minutes: number) => {
    if (!draft) return;
    await saveWindow(addDurationToStart(draft.startTime, minutes));
  };

  const changeWindow = async (startRaw: string, endRaw: string) => {
    const startTime = fromLocalDateTimeInput(startRaw);
    const endTime = fromLocalDateTimeInput(endRaw);
    if (startTime && endTime) await saveWindow({ startTime, endTime });
  };

  const toggleCheatDetection = (checked: boolean) => {
    if (!checked && draft?.webcamRequired) {
      setError("");
      setBatchSaved(false);
      patchDraft({ cheatDetectionEnabled: false, webcamRequired: false });
      void autoSave.saveField("cheatDetectionEnabled", false);
      void autoSave.saveField("webcamRequired", false);
    } else {
      updateField("cheatDetectionEnabled", checked, true);
    }
  };

  const toggleStatus = async () => {
    if (!contest || !draft || busy || !contest.permissions?.canToggleStatus) return;
    const isDraft = contest.status === "draft";
    // The page may have sat open past the saved start; once students can sit the exam it stays published.
    const started = () => !isDraft && !canUnpublish(contest.status, contest.startTime, Date.now());
    const refuseStarted = () => setError(t("examWorkspace.prepare.path.unpublishStarted", "考試已開始，不能取消發布"));
    if (started()) {
      refuseStarted();
      return;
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
          return;
        }
        if (!readiness.checklist.some((item) => item.key === "problems" && item.level === "done")) {
          const proceed = await confirm({
            title: t("examWorkspace.publish.emptyTitle"),
            body: t("adminOverview.preparation.confirm.publishWithoutProblemsBody"),
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          });
          if (!proceed) return;
        }
        const warning = await loadWarning();
        if (
          warning &&
          !(await confirm({
            title: t("settings.publishCheck.title"),
            body: warning,
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"),
            cancelLabel: tc("button.cancel"),
          }))
        ) {
          return;
        }
      } else if (
        !(await confirm({
          title: t("examWorkspace.publish.retractTitle"),
          body: t("examWorkspace.publish.retractBody"),
          confirmLabel: t("examWorkspace.publish.retract"),
          cancelLabel: tc("button.cancel"),
          danger: true,
        }))
      ) {
        return;
      } else if (started()) {
        // The start may have passed while the dialog was open.
        refuseStarted();
        return;
      }
      await updateContest(contest.id, { status: isDraft ? "published" : "draft" });
      await refreshContest();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("adminOverview.actions.publishContestFailed"));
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
    autoSave.globalStatus === "saving" ? "saving" : autoSave.globalStatus === "saved" || batchSaved ? "saved" : null;

  return {
    draft,
    startInput,
    endInput,
    saveStatus,
    erroredFields,
    retryErrored: () => erroredFields.forEach((field) => autoSave.retrySave(field)),
    error,
    busy,
    updateField,
    changeSchedule,
    applyQuickDuration,
    changeWindow,
    toggleCheatDetection,
    toggleStatus,
    deleteExam,
    flush,
    confirmModalProps: modalProps,
  };
}

export type PrepareSettings = ReturnType<typeof usePrepareSettings>;
