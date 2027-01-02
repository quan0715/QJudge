import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { Classroom, ClassroomDetail } from "@/core/entities/classroom.entity";
import { getClassroom, getClassrooms } from "@/infrastructure/api/repositories/classroom.repository";
import CreateContestModal from "@/features/classroom/components/CreateContestModal";
import { ContestProvider, useContest } from "@/features/contest/contexts";
import { examStepPath, type ExamStep } from "@/features/contest/domain/examLifecycle";
import { ExamWorkspaceSlots } from "@/features/contest/screens/exam/ExamWorkspaceSlots";
import { ExamPreparation } from "@/features/contest/screens/exam/steps/PublishStep";
import {
  Button, ChevronLeft, ChevronRight, Close, Dropdown, EmptyState, ListRow, PanelBar, PanelBarTitle,
  Spinner, ToolbarSegment, ToolbarSpacer,
} from "@/shared/ui/kit";
import { momentText } from "@/shared/ui/kit/dateTime/localTime";
import type { WorkspaceHandle } from "../../hooks/useWorkspace";
import { useWorkspaceLocation, type Workbench } from "../../hooks/useWorkspaceLocation";
import { useWorkbench } from "./WorkbenchContext";
import styles from "./ExamWorkbench.module.scss";

interface Props {
  route: Extract<Workbench, { kind: "exam" }>;
  editorRef: Ref<WorkspaceHandle>;
  setScope(scope: { id: string; label: string }): void;
  onBack?: () => void;
  onClose(): void;
  leave(go: () => void): void;
}

export default function ExamWorkbench(props: Props) {
  const id = props.route.contestId;
  return id ? (
    <ContestProvider contestId={id} enableRuntimePolling={false} enableLiveMonitoring={false}>
      <Configuration {...props} />
    </ContestProvider>
  ) : <Library {...props} />;
}

function Header({ onBack, onClose, title }: Pick<Props, "onBack" | "onClose"> & { title: string }) {
  const { t } = useTranslation("agent");
  return (
    <PanelBar className={styles.header}>
      {onBack && <ToolbarSegment square aria-label={t("workspace.back")} onClick={onBack}><ChevronLeft /></ToolbarSegment>}
      <PanelBarTitle className={styles.title}>{title}</PanelBarTitle>
      <ToolbarSpacer />
      <ToolbarSegment square aria-label={t("workspace.close")} onClick={onClose}><Close /></ToolbarSegment>
    </PanelBar>
  );
}

function Library(props: Props) {
  const { t, i18n } = useTranslation("agent");
  const { t: tc } = useTranslation("contest");
  const bench = useWorkbench()!;
  const { selectClassroom } = useWorkspaceLocation();
  const { route, setScope, editorRef } = props;
  const [rooms, setRooms] = useState<Classroom[]>();
  const [detail, setDetail] = useState<ClassroomDetail>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [creating, setCreating] = useState(false);
  const room = rooms?.find((item) => item.id === route.classroomId) ?? rooms?.[0];

  useEffect(() => {
    let active = true;
    getClassrooms("mine").then((items) => {
      if (active) setRooms(items.filter((item) => !item.isArchived && item.currentUserRole && item.currentUserRole !== "member"));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!room) return;
    if (room.id !== route.classroomId) {
      selectClassroom(room.id);
      return;
    }
    setScope({ id: room.id, label: room.name });
    let active = true;
    getClassroom(room.id).then((result) => {
      if (!active) return;
      if (result) setDetail(result);
      else setFailed(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [room, setScope, selectClassroom, route.classroomId]);

  useImperativeHandle(editorRef, () => ({
    context: room ? () => ({ type: "classroom", label: room.name, ids: { classroom_id: room.id } }) : undefined,
    flush: async () => {},
    discard() {},
    isUnsaved: () => false,
    isTyping: () => creating,
    focusField() {},
  }), [room, creating]);

  const exams = detail?.contests.filter((exam) => !route.papersOnly || exam.contestType === "paper_exam") ?? [];
  return (
    <div className={styles.panel}>
      <Header {...props} title={t(route.papersOnly ? "bench.allPapers" : "bench.exams")} />
      <div className={styles.library}>
        {rooms && room && <>
          <Dropdown label={t("bench.room")} options={rooms.map(({ id, name }) => ({ value: id, label: name }))}
            value={room.id} onChange={(id) => { setFailed(false); selectClassroom(id); }} />
          <Button kind="primary" onClick={() => setCreating(true)}>{t("bench.create")}</Button>
          {creating && <CreateContestModal open classroomId={room.id} onClose={() => setCreating(false)}
            onCreated={(id) => {
              setCreating(false);
              if (id) bench.configure(id, room.id);
              else retry((n) => n + 1);
            }} />}
        </>}
        {failed ? <EmptyState variant="block" title={t("workspace.unavailable")}
          action={<Button onClick={() => { setFailed(false); retry((n) => n + 1); }}>{t("reload")}</Button>} />
          : rooms?.length === 0 ? <EmptyState variant="block" title={t("bench.noRooms")} />
          : !detail || detail.id !== room?.id ? <Spinner size="lg" label={t("loading")} />
          : exams.length === 0 ? <EmptyState variant="block" title={t(route.papersOnly ? "bench.noPapers" : "bench.empty")} />
          : <div className={styles.list}>
            {exams.map((exam) => (
              <ListRow key={exam.contestId} flush showChevron
                title={exam.contestName}
                meta={[tc("examWorkspace.types." + exam.contestType), t("bench." + exam.contestStatus),
                  exam.contestStartTime && momentText(exam.contestStartTime, i18n.language)].filter(Boolean).join(" · ")}
                onOpen={() => route.papersOnly ? bench.design(exam.contestId) : bench.configure(exam.contestId, detail.id)}
              />
            ))}
          </div>}
      </div>
    </div>
  );
}

function Configuration({ editorRef, setScope, leave, ...props }: Props) {
  const { t } = useTranslation("agent");
  const bench = useWorkbench()!;
  const navigate = useNavigate();
  const { contest, loading, refreshContest } = useContest();
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const flushRef = useRef<() => Promise<void>>(undefined);
  const registerBeforeLeave = useCallback((flush: typeof flushRef.current) => {
    flushRef.current = flush;
    return () => { flushRef.current = undefined; };
  }, []);
  const exam = contest?.permissions?.canEditContest ? contest : null;
  useEffect(() => {
    if (exam) setScope({ id: exam.id, label: exam.name });
  }, [exam, setScope]);
  useImperativeHandle(editorRef, () => ({
    context: exam ? () => ({ type: "contest", label: exam.name, ids: { contest_id: exam.id } }) : undefined,
    flush: async () => { await flushRef.current?.(); },
    discard() {},
    isUnsaved: () => false,
    isTyping: () => !!content.current?.contains(document.activeElement),
    focusField() {},
  }), [exam]);
  const classroom = exam?.boundClassroomId ?? props.route.classroomId;
  const requestStep = (step: ExamStep, view?: "seating") => {
    if (exam && classroom) leave(() => navigate(examStepPath(classroom, exam.id, step) + (view ? "?view=" + view : "")));
  };
  const design = (questionId?: string) => {
    if (exam?.contestType === "paper_exam") bench.design(exam.id, questionId);
    else requestStep("compose");
  };
  return (
    <div className={styles.panel}>
      <Header {...props} title={exam?.name ?? t("bench.settings")} />
      <div ref={content} className={styles.content}>
        <PanelBar className={styles.actions}>
          <ToolbarSegment onClick={() => bench.configure(null, classroom)}><ChevronLeft size={16} />{t("bench.exams")}</ToolbarSegment>
          <ToolbarSpacer />
          <div className={styles.save} ref={setActionHost} />
          {exam && <Button kind="primary" size="sm" disabled={exam.contestType !== "paper_exam" && !classroom}
            onClick={() => design()}>{exam.contestType === "paper_exam" ? t("bench.design") : t("bench.problems")}<ChevronRight size={16} /></Button>}
        </PanelBar>
        {loading ? <Spinner size="lg" label={t("loading")} />
          : !exam ? <EmptyState variant="block" title={t("workspace.unavailable")}
              action={<Button onClick={() => void refreshContest()}>{t("reload")}</Button>} />
          : <ExamWorkspaceSlots.Provider value={{ registerBeforeLeave, requestStep, actionHost }}>
              <ExamPreparation contest={exam} onCompose={design} />
            </ExamWorkspaceSlots.Provider>}
      </div>
    </div>
  );
}
