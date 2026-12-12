import React, { useEffect, useMemo, useCallback, useRef, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, SkeletonBlock } from "@/shared/ui/kit";
import { useExamHandIn, useRegisterExamHandIn } from "../../components/workspace/ExamHandIn";
import { PaperCardHeader } from "../../components/workspace/ExamCardHeader";
import { useExamSessionFlow } from "@/features/contest/hooks/useExamSessionFlow";
import { ExamQuestionCard } from "../../components/exam/ExamQuestionCard";
import { PaperExamCore } from "../../components/exam/PaperExamCore";
import {
  usePaperExamAutoSave,
  usePaperExamQuestions,
  usePaperExamSaveOnLeave,
  getMarkedQuestionIds,
  saveMarkedQuestionIds,
} from "./hooks";
import { hasExamPrecheckPassed } from "@/features/contest/anticheat/examPrecheckGate";
import { useExamCapture } from "@/features/contest/contexts/ExamCaptureContext";
import type { ExamItem } from "../../types/exam.types";
import { buildPaperQuestionLabels } from "../../domain/paperQuestionLabels";
import { buildQuestionPresentationById } from "../../components/exam/questionPresentation";
import styles from "./PaperExamAnswering.module.scss";
import useExamSubmissionProgress from "@/features/contest/hooks/useExamSubmissionProgress";
import ExamSubmissionProgressModal from "@/features/contest/components/exam/ExamSubmissionProgressModal";
import { getExamReceiptPath, getClassroomContestDashboardPath } from "@/features/contest/domain/contestRoutePolicy";
import {
  exitFullscreen,
  isFullscreen,
} from "@/infrastructure/browser/fullscreen";
import { clearExamCaptureSessionId } from "@/shared/state/examCaptureSessionStore";
import { stopCaptureForContest } from "@/features/contest/anticheat/captureLifecycle";
import { flushUploadsForSubmit } from "@/features/contest/anticheat/integrity/flushUploadsForSubmit";
import { useIntegrityUploadOwner } from "@/features/contest/contexts/IntegrityUploadProvider";
import type {
  ExamQuestionAnswerFormat,
  ExamQuestionType,
} from "@/core/entities/contest.entity";

const PaperExamAnsweringScreen: React.FC = () => {
  const { t } = useTranslation(["contest", "common"]);
  const navigate = useNavigate();
  const { classroomId, contestId: routeContestId } = useParams<{
    classroomId?: string;
    contestId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { contestId, contest, submitExam, loading } = useExamSessionFlow();
  const effectiveClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const classroomContestContext =
    classroomId && routeContestId
      ? { classroomId, contestId: routeContestId }
      : null;
  const dashboardPath =
    classroomContestContext
      ? getClassroomContestDashboardPath(
          classroomContestContext.classroomId!,
          classroomContestContext.contestId!,
        )
      : effectiveClassroomId && contestId
        ? getClassroomContestDashboardPath(effectiveClassroomId, contestId)
        : "";
  const receiptPath = effectiveClassroomId && contestId ? getExamReceiptPath(effectiveClassroomId, contestId) : dashboardPath;
  const integrityOwner = useIntegrityUploadOwner();
  const submitProgress = useExamSubmissionProgress();

  const { items, sections, answers, setAnswers, answeredIds, loadingQuestions } =
    usePaperExamQuestions(contestId);
  const questionLabels = useMemo(
    () => buildPaperQuestionLabels(items.flatMap((item) => item.kind === "question" ? [item.data] : [])),
    [items],
  );
  const questionIds = useMemo(
    () => items.filter((item) => item.kind === "question").map((item) => item.data.id),
    [items]
  );
  const singleModePresentationById = useMemo(
    () => buildQuestionPresentationById(sections, "single"),
    [sections],
  );
  const allModePresentationById = useMemo(
    () => buildQuestionPresentationById(sections, "all"),
    [sections],
  );
  const autoSave = usePaperExamAutoSave({
    contestId,
    questionIds,
    setAnswers,
  });

  const [markedIds, setMarkedIds] = useState<Set<string>>(() =>
    getMarkedQuestionIds(contestId),
  );
  useEffect(() => {
    setMarkedIds(getMarkedQuestionIds(contestId));
  }, [contestId]);
  const toggleMark = useCallback((id: string) => {
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      saveMarkedQuestionIds(contestId, next);
      return next;
    });
  }, [contestId]);

  const isInProgress = contest?.examStatus === "in_progress";
  const isSubmitted = contest?.examStatus === "submitted";
  const precheckPassed = contestId ? hasExamPrecheckPassed(contestId) : false;
  const {
    uploadSessionId: anticheatUploadSessionId,
    flushPendingUploads,
    forceStopCapture,
  } = useExamCapture();

  const { markDirty, saveIfDirty, flushAll, saveStatus: saveOnLeaveStatus } = usePaperExamSaveOnLeave({
    contestId,
    answers,
    items,
  });
  const saveStatus = autoSave.saveStatus === "error" || saveOnLeaveStatus === "error" ? "error" : "idle";

  const handleAnswerChange = useCallback(
    (
      questionId: string,
      value: unknown,
      questionType?: ExamQuestionType,
      answerFormat?: ExamQuestionAnswerFormat,
    ) => {
      autoSave.handleAnswerChange(questionId, value, questionType, answerFormat);
      markDirty(questionId);
    },
    [autoSave, markDirty],
  );

  const handleBlur = useCallback(
    (questionId: string) => {
      void saveIfDirty(questionId).catch(() => {});
    },
    [saveIfDirty],
  );

  const handleActiveIndexChange = useCallback(
    (prevIndex: number, nextIndex: number) => {
      const prevItem = items[prevIndex];
      if (prevItem?.kind === "question") {
        void saveIfDirty(prevItem.data.id).catch(() => {});
      }
      const nextItem = items[nextIndex];
      if (nextItem?.kind === "question" && searchParams.get("q") !== nextItem.data.id) {
        setSearchParams((params) => {
          const next = new URLSearchParams(params);
          next.set("q", nextItem.data.id);
          return next;
        }, { replace: true });
      }
    },
    [items, saveIfDirty, searchParams, setSearchParams],
  );

  const hasLoggedExamEntryRef = useRef(false);
  const isLoggingExamEntryRef = useRef(false);

  const runSubmitWithProgress = useCallback(async () => {
    const success = await submitProgress.run({
      handlers: {
        checking: async () => {
          await autoSave.flushAll();
          await flushAll();
        },
        uploading: () => flushUploadsForSubmit(flushPendingUploads),
        finalizing: async () => {
          const ok = await submitExam(anticheatUploadSessionId || undefined);
          if (!ok) {
            throw new Error(t("answering.error.submitFailed", "交卷失敗"));
          }
          if (contestId) {
            clearExamCaptureSessionId(contestId);
          }
          const stopResult = contestId
            ? stopCaptureForContest(contestId, "submitted")
            : null;
          if (!stopResult) {
            forceStopCapture("submitted");
          }
          if (isFullscreen()) {
            await exitFullscreen().catch(() => {});
          }
        },
      },
    });
    if (!success) submitProgress.close();
    return success;
  }, [
    anticheatUploadSessionId,
    autoSave.flushAll,
    contestId,
    flushAll,
    flushPendingUploads,
    forceStopCapture,
    submitExam,
    submitProgress,
    t,
  ]);

  // Precheck gating lives in RuntimeRouteWrapper — the single owner for every
  // contest type. This screen only cleans up after its own submission.
  useEffect(() => {
    if (!contestId || !contest || contest.contestType !== "paper_exam") return;
    if (contest.examStatus !== "submitted") return;

    clearExamCaptureSessionId(contestId);
    const stopResult = stopCaptureForContest(contestId, "submitted");
    if (!stopResult) {
      forceStopCapture("submitted");
    }
    if (isFullscreen()) exitFullscreen().catch(() => {});
  }, [contest, contestId, forceStopCapture]);

  useEffect(() => {
    if (
      !contestId ||
      !contest ||
      contest.contestType !== "paper_exam" ||
      !contest.cheatDetectionEnabled ||
      contest.examStatus !== "in_progress" ||
      !precheckPassed ||
      !integrityOwner?.captureReady ||
      hasLoggedExamEntryRef.current ||
      isLoggingExamEntryRef.current
    ) {
      return;
    }

    isLoggingExamEntryRef.current = true;
    const clientOccurredAtMs = Date.now();
    // Contest data can arrive before runtime admission. Wait only for event
    // ownership, never gate answering on monitoring readiness or delivery.
    void integrityOwner.emitter.emit({
      eventType: "exam_entered",
      clientOccurredAtMs,
      payload: {
        source: "paper_exam:answering_screen",
        ...(anticheatUploadSessionId
          ? { upload_session_id: anticheatUploadSessionId }
          : {}),
      },
    }).then(
      () => {
        hasLoggedExamEntryRef.current = true;
      },
      () => {
        isLoggingExamEntryRef.current = false;
      },
    );
  }, [
    anticheatUploadSessionId,
    contest,
    contestId,
    integrityOwner,
    precheckPassed,
  ]);

  const requestedQuestionId = searchParams.get("q");
  const reviewRequested = searchParams.get("review") === "1";
  const syncIndex = useMemo(() => {
    if (!requestedQuestionId || items.length === 0) return null;
    const index = items.findIndex(
      (item) => item.kind === "question" && item.data.id === requestedQuestionId
    );
    return index >= 0 ? index : null;
  }, [requestedQuestionId, items]);

  const openQuestionFromHandIn = useCallback((id: string) => {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.set("q", id);
      next.delete("review");
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const renderItem = useCallback(
    (item: ExamItem, _index: number, mode: "single" | "all", footer?: React.ReactNode) => {
      if (item.kind !== "question") return null;
      const presentation =
        mode === "single"
          ? singleModePresentationById.get(item.data.id)
          : allModePresentationById.get(item.data.id);
      return (
        <ExamQuestionCard
          layout="answer"
          footer={footer}
          question={item.data}
          group={presentation?.group}
          showGroupStem={presentation?.showGroupStem ?? false}
          index={item.data.order}
          displayLabel={questionLabels.get(item.data.id)?.label}
          groupLabel={questionLabels.get(item.data.id)?.groupLabel}
          answer={answers[item.data.id]}
          onAnswerChange={handleAnswerChange}
          onBlur={handleBlur}
          isMarked={markedIds.has(item.data.id)}

        />
      );
    },
    [
      answers,
      dashboardPath,
      navigate,
      allModePresentationById,
      handleAnswerChange,
      handleBlur,
      markedIds,
      singleModePresentationById,
      questionLabels,
      toggleMark,
    ],
  );


  const handIn = useExamHandIn();
  useRegisterExamHandIn(isInProgress && !loading && !loadingQuestions && items.length ? {
    items: () => items.map(item => ({
      id: item.data.id, label: questionLabels.get(item.data.id)?.label ?? String(item.data.order),
      state: markedIds.has(item.data.id) ? "marked" : answeredIds.has(item.data.id) ? "answered" : "unanswered",
    })),
    jumpTo: openQuestionFromHandIn, receiptPath, submit: runSubmitWithProgress,
  } : null);
  useEffect(() => {
    if (!reviewRequested || !handIn.available) return;
    handIn.open();
    setSearchParams(params => { const next = new URLSearchParams(params); next.delete("review"); return next; }, {replace:true});
  }, [reviewRequested, handIn.available, handIn.open, setSearchParams]);
  if (isSubmitted && !handIn.submitting) return <Navigate to={receiptPath} replace />;

  if (loadingQuestions) {
    return (
      <div className={styles.centered}>
        <SkeletonBlock />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={styles.centered}>
        <span>{t("answering.noQuestions")}</span>
      </div>
    );
  }

  return (
    <>
      <PaperExamCore
        workbench
        items={items}
        answeredIds={answeredIds}
        markedIds={markedIds}
        styles={styles}
        syncIndex={syncIndex}
        renderItem={renderItem}
        onActiveIndexChange={handleActiveIndexChange}
        externalNavigator showToolbar={false}
        renderHeader={(item, index, select) => item.kind === "question" && <PaperCardHeader question={item.data}
          label={questionLabels.get(item.data.id)?.label ?? String(index+1)} index={index} total={items.length} select={select}
          marked={markedIds.has(item.data.id)} toggle={() => toggleMark(item.data.id)}
          status={saveStatus === "error" && <>{t("studentWorkspace.saveFailed")} <Button kind="ghost" onClick={() => {
            void autoSave.flushAll().then(flushAll).catch(() => {});
          }}>{t("studentWorkspace.retry", "重試")}</Button></>} />}
      />
      <ExamSubmissionProgressModal
        state={submitProgress.state}
        onRequestClose={submitProgress.close}
      />
    </>
  );
};

export default PaperExamAnsweringScreen;
