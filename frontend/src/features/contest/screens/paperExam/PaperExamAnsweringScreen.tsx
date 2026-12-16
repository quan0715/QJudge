import { buildExamAnswerPayload } from "./hooks/usePaperExamAutoSave";
import { useRehearsalHandIn } from "../../hooks/useRehearsalHandIn";
import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import React, { useEffect, useMemo, useCallback, useRef, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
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
import { getExamPreviewReceiptPath, getExamReceiptPath, getClassroomContestDashboardPath } from "@/features/contest/domain/contestRoutePolicy";
import {
  exitFullscreen,
  isFullscreen,
} from "@/infrastructure/browser/fullscreen";
import { clearExamCaptureSessionId } from "@/shared/state/examCaptureSessionStore";
import { stopCaptureForContest } from "@/features/contest/anticheat/captureLifecycle";
import { flushUploadsForSubmit } from "@/features/contest/anticheat/integrity/flushUploadsForSubmit";
import { useIntegrityUploadOwner } from "@/features/contest/contexts/IntegrityUploadProvider";
import { useAuth } from "@/features/auth/contexts/AuthContext";

const PaperExamAnsweringScreen = () => {
  const session = useExamSessionFlow();
  const { user } = useAuth();
  const { contestId, contest } = session;
  const rehearsal = useExamRehearsal();
  const scope = !rehearsal && user && contestId && contest?.startedAt
    ? JSON.stringify([user.id, contestId, contest.startedAt]) : undefined;
  return <AnsweringSession key={scope ?? contestId} session={session} draftScope={scope} />;
};

function AnsweringSession({ session, draftScope }: {
  session: ReturnType<typeof useExamSessionFlow>;
  draftScope?: string;
}) {
  const { t } = useTranslation(["contest", "common"]);
  const { classroomId, contestId: routeContestId } = useParams<{
    classroomId?: string;
    contestId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { contestId, contest, submitExam, loading } = session;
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
  const rehearsal = !!useExamRehearsal();
  const handInTrial = useRehearsalHandIn(contestId);
  const receipt = rehearsal ? getExamPreviewReceiptPath : getExamReceiptPath;
  const receiptPath = effectiveClassroomId && contestId ? receipt(effectiveClassroomId, contestId) : dashboardPath;
  const integrityOwner = useIntegrityUploadOwner();
  const submitProgress = useExamSubmissionProgress();

  const { items, sections, answers, setAnswers, answeredIds, loadingQuestions, savedVersions, loadingAnswers, answerLoadFailed, retryLoad } =
    usePaperExamQuestions(contestId, rehearsal);
  const questionLabels = useMemo(
    () => buildPaperQuestionLabels(items.flatMap((item) => item.kind === "question" ? [item.data] : [])),
    [items],
  );
  const questionIds = useMemo(
    () => items.filter((item) => item.kind === "question").map((item) => item.data.id),
    [items]
  );
  const presentationById = useMemo(
    () => buildQuestionPresentationById(sections),
    [sections],
  );
  const autoSave = usePaperExamAutoSave({
    contestId: rehearsal ? undefined : contestId,
    questionIds,
    draftScope,
    savedVersions,
    setAnswers,
  });

  const [markedIds, setMarkedIds] = useState<Set<string>>(() =>
    getMarkedQuestionIds(draftScope),
  );
  useEffect(() => {
    setMarkedIds(getMarkedQuestionIds(draftScope));
  }, [draftScope]);
  const toggleMark = useCallback((id: string) => {
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      saveMarkedQuestionIds(draftScope, next);
      return next;
    });
  }, [draftScope]);

  const isInProgress = contest?.examStatus === "in_progress";
  const isSubmitted = contest?.examStatus === "submitted";
  const precheckPassed = contestId ? hasExamPrecheckPassed(contestId) : false;
  const {
    uploadSessionId: anticheatUploadSessionId,
    flushPendingUploads,
    forceStopCapture,
  } = useExamCapture();

  const { handleAnswerChange, saveIfDirty, failures, flushAll } = autoSave;
  const unsavedIds = useMemo(() => new Set(failures.keys()), [failures]);

  const handleActiveIndexChange = useCallback(
    (prevIndex: number, nextIndex: number) => {
      const prevItem = items[prevIndex];
      if (prevItem?.kind === "question") {
        saveIfDirty(prevItem.data.id);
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
          await flushAll();
        },
        uploading: () => rehearsal ? Promise.resolve() : flushUploadsForSubmit(flushPendingUploads),
        finalizing: async () => {
          if (rehearsal) {
            const snapshot: Record<string, unknown> = {};
            for (const item of items) {
              if (item.kind !== "question" || !(item.data.id in answers)) continue;
              const { id, questionType, answerFormat } = item.data;
              snapshot[id] = buildExamAnswerPayload(answers[id], questionType, answerFormat);
            }
            await handInTrial(snapshot);
            return;
          }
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
    answers,
    items,
    handInTrial,
    anticheatUploadSessionId,
    contestId,
    flushAll,
    flushPendingUploads,
    forceStopCapture,
    submitExam,
    rehearsal,
    submitProgress,
    t,
  ]);

  // Precheck gating lives in RuntimeRouteWrapper — the single owner for every
  // contest type. This screen only cleans up after its own submission.
  useEffect(() => {
    if (rehearsal || !contestId || !contest || contest.contestType !== "paper_exam") return;
    if (contest.examStatus !== "submitted") return;

    clearExamCaptureSessionId(contestId);
    const stopResult = stopCaptureForContest(contestId, "submitted");
    if (!stopResult) {
      forceStopCapture("submitted");
    }
    if (isFullscreen()) exitFullscreen().catch(() => {});
  }, [contest, contestId, forceStopCapture, rehearsal]);

  useEffect(() => {
    if (
      !contestId ||
      !contest ||
      contest.contestType !== "paper_exam" ||
      rehearsal ||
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
    rehearsal,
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
    (item: ExamItem, _index: number, footer?: React.ReactNode) => {
      if (item.kind !== "question") return null;
      const presentation =
        presentationById.get(item.data.id);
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
          onBlur={saveIfDirty}
          isMarked={markedIds.has(item.data.id)}

        />
      );
    },
    [
      answers,
      handleAnswerChange,
      saveIfDirty,
      markedIds,
      presentationById,
      questionLabels,
    ],
  );


  const handIn = useExamHandIn();
  useRegisterExamHandIn(isInProgress && !loading && !loadingQuestions && !loadingAnswers && items.length ? {
    items: () => items.map(item => ({
      id: item.data.id, label: questionLabels.get(item.data.id)?.label ?? String(item.data.order),
      marked: markedIds.has(item.data.id),
      state: answeredIds.has(item.data.id) ? "answered" : "unanswered",
    })),
    jumpTo: openQuestionFromHandIn, receiptPath, submit: runSubmitWithProgress,
  } : null);
  const { available, open } = handIn;
  useEffect(() => {
    if (!reviewRequested || !available) return;
    open();
    setSearchParams(params => { const next = new URLSearchParams(params); next.delete("review"); return next; }, {replace:true});
  }, [reviewRequested, available, open, setSearchParams]);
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
        items={items}
        answeredIds={answeredIds}
        markedIds={markedIds}
        unsavedIds={unsavedIds}
        styles={styles}
        syncIndex={syncIndex}
        renderItem={renderItem}
        onActiveIndexChange={handleActiveIndexChange}
        renderHeader={(item, index, select) => item.kind === "question" && <>
          <PaperCardHeader question={item.data}
          label={questionLabels.get(item.data.id)?.label ?? String(index+1)} index={index} total={items.length} select={select}
          marked={markedIds.has(item.data.id)} toggle={() => toggleMark(item.data.id)}
          />
          {(failures.size > 0 || answerLoadFailed) && (
            <div className={styles.failure} role="alert">
              {answerLoadFailed && <>
                {t("answering.error.loadAnswersFailed")}
                <Button kind="ghost" onClick={retryLoad}>{t("studentWorkspace.retry", "重試")}</Button>
              </>}
              {Array.from(failures, ([id, reason]) => (
                <Button key={id} kind="ghost" onClick={() => openQuestionFromHandIn(id)}>
                  {questionLabels.get(id)?.label} · {reason === "invalid"
                    ? t("studentWorkspace.invalidAnswer") : t("studentWorkspace.saveFailed", "儲存失敗")}
                </Button>
              ))}
              {[...failures.values()].includes("offline") && (
                <Button kind="ghost" onClick={() => void flushAll().catch(() => {})}>
                  {t("studentWorkspace.retry", "重試")}
                </Button>
              )}
            </div>
          )}
        </>}
      />
      <ExamSubmissionProgressModal
        state={submitProgress.state}
        onRequestClose={submitProgress.close}
      />
    </>
  );
};

export default PaperExamAnsweringScreen;
