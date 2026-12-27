import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Menu, OverflowMenuHorizontal } from "@popcornt/ui";
import { useToast } from "@/shared/contexts";
import {
  Button,
  ChevronRight,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogFooter,
  DialogTitle,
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
import { useAgentDraft, useAgentSession } from "../../contexts/agentSession";
import styles from "./Conversation.module.scss";

interface ConversationHeaderProps {
  mood: XiaomiMood;
  aside?: string;
  reaction?: string;
  switchingDisabled?: boolean;
  steps?: readonly ProgressItem[];
  welcome: boolean;
  hasPaper: boolean;
  canRestart: boolean;
  onLeave(go: () => void): void;
  /** Only this pane is on screen. */
  isSingle: boolean;
  /** The way to the open exam, unless that is on screen as well. `isCalling`: something waits for the teacher there. */
  exam: { expanded?: boolean; name: string; show(): void; isCalling: boolean } | null;
}

export function ConversationHeader({ mood, aside, reaction, switchingDisabled, steps = [], welcome, hasPaper, canRestart, onLeave, isSingle, exam }: ConversationHeaderProps) {
  const { t } = useTranslation("agent");
  const bench = useWorkbench();
  const activity = useAgentActivity();
  const task = activity?.tasks.find((item) => item.session_id === activity.currentId);
  const activeTasks = activity?.tasks.filter(isRunning).length ?? 0;
  const pausedTasks = activity?.tasks.filter(needsTeacher).length ?? 0;
  const returnToMain = () => onLeave(() => activity?.visit(null));
  const action = activity?.currentId ? t("tasks.back")
    : pausedTasks ? t("tasks.waiting", { number: pausedTasks })
    : activeTasks ? t("tasks.working", { number: activeTasks })
    : activity?.tasks.length ? t("tasks.tasks")
    : null;
  const navigate = useNavigate();
  const [draft] = useAgentDraft();
  const { showToast } = useToast();
  const { restart } = useAgentSession();
  const [confirming, setConfirming] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const bodyId = useId();

  const handleRestart = async () => {
    setRestarting(true);
    try {
      await restart();
    } catch {
      showToast({ kind: "error", title: t("restartFailed") });
    } finally {
      setRestarting(false);
      setConfirming(false);
    }
  };

  const showExam = t(exam?.expanded ? "fold" : "workspace.showNamed", { name: exam?.name });
  const [poked, setPoked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const pointer = useRef<[number, number] | null>(null);
  const hasSteps = steps.length > 0;
  useEffect(() => {
    if (!hasSteps) setExpanded(false);
  }, [hasSteps]);
  useEffect(() => {
    if (!poked) return;
    const timer = window.setTimeout(() => setPoked(false), 1800);
    return () => window.clearTimeout(timer);
  }, [poked]);
  const notice = activity?.notice;
  const taskUpdate = notice ? t("tasks.kinds." + notice.kind) + " · " + t("tasks.status." + notice.status) : null;
  const bubble = aside ?? reaction ?? (poked ? t("here") : taskUpdate);

  return (
    <>
      <div className={styles.identity}>
        <div className={styles.portrait}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") setExpanded(false); }}>
          <Button kind="ghost" className={styles.poke}
            aria-label={t(hasSteps ? "progress.label" : "poke")}
            aria-expanded={hasSteps ? expanded : undefined}
            onPointerDown={(e) => { pointer.current = [e.clientX, e.clientY]; }}
            onClick={(e) => {
              const origin = pointer.current;
              if (e.detail && origin && Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) > 8) return;
              if (hasSteps) setExpanded((open) => !open);
              else setPoked(true);
            }}>
            <Xiaomi mood={(poked || reaction) && !aside ? "happy" : draft && (mood === "daze" || mood === "review") ? "listening" : mood} />
          </Button>
          {bubble && (
            <div role="status" className={styles.aside}>
              <span>{bubble}</span>
              {aside && <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>}
            </div>
          )}
          {expanded && hasSteps && <div className={styles.steps}><ProgressList items={steps} /></div>}
        </div>
        <h1>{task ? t("tasks.kinds." + task.kind) : t(welcome ? "welcome" : "name")}</h1>
        {activity && action && (
          <Button kind="ghost" size="sm" className={styles.activity} aria-live="polite"
            disabled={!!activity.currentId && switchingDisabled}
            onClick={() => activity.currentId ? returnToMain() : activity.display("tasks")}>
            {!activity.currentId && (pausedTasks > 0 || activeTasks > 0) && (
              <StatusIndicator iconOnly tone={pausedTasks ? "warning" : "accent"} />
            )}
            {action}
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
            <ToolbarSegment square ref={menuRef} aria-label={t("menu")}>
              <OverflowMenuHorizontal size={16} aria-hidden="true" />
            </ToolbarSegment>
          }
          items={[
            ...(activity ? [
              { key: "tasks", label: t("tasks.tasks"), onSelect: () => activity.display("tasks") },
              { key: "preferences", label: t("tasks.preferences"), onSelect: () => activity.display("preferences") },
            ] : []),
            {
              key: "classrooms",
              label: t("backToClassrooms"),
              onSelect: () => onLeave(() => navigate("/classrooms")),
            },
            ...(activity?.currentId ? [] : [
              { key: "restart", label: t("restart"), disabled: !canRestart, onSelect: () => setConfirming(true) },
            ]),
          ]}
        />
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
      {/* ConfirmDialog returns the focus to its opener, a menu item that is gone by then. */}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        role="alertdialog"
        describedBy={bodyId}
        initialFocusRef={cancelRef}
        returnFocusRef={menuRef}
        preventCloseOnEscape={restarting}
        preventCloseOnClickOutside={restarting}
      >
        <DialogBar>
          <DialogTitle>{t("restartTitle")}</DialogTitle>
        </DialogBar>
        <DialogBody id={bodyId}>{t("restartBody")}</DialogBody>
        <DialogFooter>
          <DialogCancel ref={cancelRef} disabled={restarting} onClick={() => setConfirming(false)}>
            {t("cancel")}
          </DialogCancel>
          <DialogAction loading={restarting} onClick={() => void handleRestart()}>
            {t("restart")}
          </DialogAction>
        </DialogFooter>
      </Dialog>
    </>
  );
}
