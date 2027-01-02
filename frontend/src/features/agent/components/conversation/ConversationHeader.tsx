import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Menu, OverflowMenuHorizontal } from "@popcornt/ui";
import {
  Button,
  ChevronRight,
  PanelBar,
  StatusIndicator,
  ToolbarSegment,
  ToolbarSpacer,
} from "@/shared/ui/kit";
import { useAgentActivity } from "../../contexts/agentActivity";
import { isRunning, needsTeacher } from "../../domain/tasks";
import { useWorkbench } from "../workspace/WorkbenchContext";
import { ProgressList } from "./ProgressList";
import type { ProgressItem } from "../../domain/messageProgress";
import { Xiaomi, type XiaomiMood } from "./Xiaomi";
import { useAgentDraft } from "../../contexts/agentSession";
import styles from "./Conversation.module.scss";

interface ConversationHeaderProps {
  mood: XiaomiMood;
  aside?: string;
  switchingDisabled?: boolean;
  steps?: readonly ProgressItem[];
  welcome: boolean;
  hasPaper: boolean;
  onLeave(go: () => void): void;
  /** Only this pane is on screen. */
  isSingle: boolean;
  /** The way to the open exam, unless that is on screen as well. `isCalling`: something waits for the teacher there. */
  exam: { expanded?: boolean; name: string; show(): void; isCalling: boolean } | null;
}

export function ConversationHeader({ mood, aside, switchingDisabled, steps = [], welcome, hasPaper, onLeave, isSingle, exam }: ConversationHeaderProps) {
  const { t } = useTranslation("agent");
  const bench = useWorkbench();
  const activity = useAgentActivity();
  const task = activity?.tasks.find((item) => item.session_id === activity.currentId);
  const activeTasks = activity?.tasks.filter(isRunning).length ?? 0;
  const pausedTasks = activity?.tasks.filter(needsTeacher).length ?? 0;
  const returnToMain = () => onLeave(() => activity?.visit(null));
  const background = activity?.currentId ? null
    : pausedTasks ? t("tasks.waiting", { number: pausedTasks })
    : activeTasks ? t("tasks.working", { number: activeTasks })
    : null;
  const navigate = useNavigate();
  const [draft] = useAgentDraft();
  const showExam = t(exam?.expanded ? "fold" : "workspace.showNamed", { name: exam?.name });
  const [poked, setPoked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const pointer = useRef<[number, number] | null>(null);
  const hasSteps = steps.length > 0;
  const opensTasks = isSingle && !!activity;
  if ((!hasSteps || opensTasks) && expanded) setExpanded(false);
  useEffect(() => {
    if (!poked) return;
    const timer = window.setTimeout(() => setPoked(false), 1800);
    return () => window.clearTimeout(timer);
  }, [poked]);
  const notice = activity?.notice;
  const taskUpdate = notice ? t("tasks.kinds." + notice.kind) + " · " + t("tasks.status." + notice.status) : null;
  const bubble = aside ?? (poked ? t("here") : taskUpdate ?? background);
  const helping = !activity?.currentId && activeTasks > 0 && !pausedTasks && !taskUpdate;
  const pose = poked && !aside ? "happy" : draft && (mood === "daze" || mood === "review")
    ? "listening" : helping && mood === "daze" ? "thinking" : mood;

  return (
    <>
      <div className={styles.identity}>
        <div className={styles.portrait}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") setExpanded(false); }}>
          <Button kind="ghost" className={styles.poke}
            aria-label={t(opensTasks ? "tasks.tasks" : hasSteps ? "progress.label" : "poke")}
            aria-haspopup={opensTasks ? "dialog" : undefined}
            aria-expanded={opensTasks ? activity.panel === "tasks" : hasSteps ? expanded : undefined}
            onPointerDown={(e) => { pointer.current = [e.clientX, e.clientY]; }}
            onClick={(e) => {
              const origin = pointer.current;
              if (e.detail && origin && Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) > 8) return;
              if (opensTasks) activity.display("tasks");
              else if (hasSteps) setExpanded((open) => !open);
              else setPoked(true);
            }}>
            <Xiaomi mood={pose} />
          </Button>
          {bubble && (
            <div role="status" className={styles.aside}>
              <span>{bubble}</span>
              {(aside || (helping && !poked)) && <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>}
            </div>
          )}
          {expanded && hasSteps && <div className={styles.steps}><ProgressList items={steps} /></div>}
        </div>
        <h1>{task ? t("tasks.kinds." + task.kind) : t(welcome ? "welcome" : "name")}</h1>
        {activity?.currentId && (
          <Button kind="ghost" size="sm" className={styles.activity}
            disabled={switchingDisabled} onClick={returnToMain}>
            {t("tasks.back")}
            <ChevronRight size={16} aria-hidden />
          </Button>
        )}
        {welcome && <p>{t(hasPaper ? "examIntro" : "intro")}</p>}
      </div>
      <PanelBar className={styles.tools}>
        <Menu
          label={t("menu")}
          className={isSingle ? styles.touchMenu : undefined}
          trigger={
            <ToolbarSegment square aria-label={t("menu")}>
              <OverflowMenuHorizontal size={16} aria-hidden="true" />
            </ToolbarSegment>
          }
          items={[
            ...(activity ? [
              { key: "preferences", label: t("tasks.preferences"), onSelect: () => activity.display("preferences") },
            ] : []),
            ...(isSingle && bench?.navigation ? [
              { key: "paper", label: t("bench.papers"), onSelect: bench.navigation.paper },
            ] : []),
            {
              key: "classrooms",
              label: t("backToClassrooms"),
              onSelect: bench?.navigation?.classrooms ?? (() => onLeave(() => navigate("/classrooms"))),
            },
          ]}
        />
        {isSingle && bench?.navigation?.account}
        <ToolbarSpacer />
        {bench && !bench.route && (
          <ToolbarSegment onClick={() => bench.configure(null)}>{t("bench.exams")}</ToolbarSegment>
        )}
        {exam && (
          <ToolbarSegment
            className={styles.exam}
            title={showExam}
            aria-expanded={exam.expanded}
            aria-label={exam.isCalling ? t("workspace.marked", { name: showExam, mark: t("workspace.findings") }) : showExam}
            onClick={exam.show}
          >
            {exam.isCalling && <StatusIndicator iconOnly tone="warning" />}
            <span>{t(exam.expanded ? "foldLabel" : "workspace.name")}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </ToolbarSegment>
        )}
      </PanelBar>
    </>
  );
}
