import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ChatRunStatus } from "@/core/types/chatbot.types";
import {
  agentActivityRepository as api,
  type AgentPreferences, type AgentTask,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { useMediaQuery } from "@/shared/hooks";
import { useToast } from "@/shared/contexts";
import {
  Button, Close, ConfirmDialog, Dialog, DialogBar, DialogBody, DialogClose, Disclosure,
  DialogTitle, SegmentedChoice, Spinner, StatusIndicator, TextArea, type StatusTone,
} from "@/shared/ui/kit";
import { useAgentSession } from "../../contexts/agentSession";
import { useAgentActivity, type AgentActivity, type ActivityPanel } from "../../contexts/agentActivity";
import { canRetry, isRunning, needsLogin, needsTeacher, reachedStepLimit } from "../../domain/tasks";
import type { Workspace } from "../../hooks/useWorkspace";
import type { ProgressItem } from "../../domain/messageProgress";
import { ProgressList } from "./ProgressList";
import styles from "./Activity.module.scss";

const tones: Record<ChatRunStatus, StatusTone> = {
  running: "accent", queued: "neutral", awaiting_approval: "warning", awaiting_user_answer: "warning",
  completed: "success", failed: "danger", cancelled: "neutral",
};

interface Props {
  workspace: Pick<Workspace, "leave">;
  switchingDisabled: boolean;
  sessionId: string | null;
  canDock: boolean;
  steps: readonly ProgressItem[];
}

export function ActivityDialog({ workspace, switchingDisabled, sessionId, canDock, steps }: Props) {
  const wide = useMediaQuery("(min-width: 900px)");
  const [instructions, setInstructions] = useState<string>();
  const activity = useAgentActivity();
  const { t, i18n } = useTranslation("agent");
  const { showToast } = useToast();
  const { reopen, hold, restart } = useAgentSession();
  // Keep the identity we actually showed the teacher, even if another tab starts over.
  const [target, setTarget] = useState<{ id: string | null }>();
  const [restartFailed, setRestartFailed] = useState(false);
  const [confirmStop, setConfirmStop] = useState<string>();
  const [busy, setBusy] = useState(false);
  const posting = useRef(false);
  if (!activity?.panel) return null;
  const { tasks, display, panel, preferences, retry } = activity;
  const execute = async (perform: () => Promise<void>, onError?: () => void) => {
    if (posting.current) return;
    const release = hold();
    posting.current = true;
    setBusy(true);
    try {
      await perform();
    } catch (error) {
      if (onError) onError();
      else showToast({ kind: "error", title: t("tasks.error"), subtitle: (error as Error).message });
    } finally {
      posting.current = false;
      setBusy(false);
      release();
    }
  };
  const visit = (task: AgentTask) => {
    display(null);
    if (task.session_id !== activity.currentId) workspace.leave(() => activity.visit(task));
  };
  const stop = (task: AgentTask) => execute(async () => {
    await api.cancel(task.run_id);
    setConfirmStop(undefined);
    activity.refresh();
    if (task.session_id === activity.currentId) reopen();
  });
  const again = (task: AgentTask) => execute(async () => {
    await retry(task);
    if (task.session_id === activity.currentId) reopen();
  });
  const mainSettings = panel === "preferences" && !activity.currentId;
  const confirmRestart = () => {
    if (!mainSettings || !target || switchingDisabled || posting.current) return;
    void execute(async () => {
      await restart(target.id);
      display(null);
    }, () => {
      setTarget(undefined);
      setRestartFailed(true);
    });
  };
  const error = panel === "tasks" ? activity.tasksError : activity.preferencesError;
  const when = new Intl.DateTimeFormat(i18n.language, {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const groups = [
    { label: t("tasks.attention"), items: tasks.filter((task) => needsTeacher(task) || task.status === "failed") },
    { label: t("tasks.ongoing"), items: tasks.filter(isRunning) },
    { label: t("tasks.finished"), items: tasks.filter((task) => task.status === "completed") },
    { label: t("tasks.status.cancelled"), items: tasks.filter((task) => task.status === "cancelled") },
  ];
  return (
    <ActivitySurface docked={canDock && wide} busy={busy} title={t("tasks." + panel)} close={() => display(null)}>
      <SegmentedChoice<ActivityPanel>
        className={styles.switcher} label={t("name")} value={panel} disabled={busy}
        options={[
          { value: "tasks", label: t("tasks.activity") },
          { value: "preferences", label: t("tasks.preferences") },
        ]}
        onChange={(next) => {
          setConfirmStop(undefined);
          display(next);
        }}
      />
      <div className={styles.content}>
        {error ? (
          <Button onClick={activity.refresh}>{t("tasks.refresh")}</Button>
        ) : panel === "tasks" ? (
          <div className={styles.form}>
            {activity.loading && <Spinner label={t("loading")} />}
            {!!steps.length && <ProgressList items={steps} />}
            {!activity.loading && !tasks.length && !steps.length && <p className={styles.empty}>{t("tasks.empty")}</p>}
            {groups.map(({ label, items }) => !items.length ? null : (
              <section key={label}>
                <h3>{label}</h3>
                <ul className={styles.list}>
                  {items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map((task) => (
                    <li key={task.session_id}>
                      <Button className={styles.item} kind="ghost" disabled={busy || switchingDisabled}
                        aria-current={task.session_id === activity.currentId || undefined} onClick={() => visit(task)}>
                        <span className={styles.row}>
                          <StatusIndicator iconOnly tone={tones[task.status]} />
                          <span className={styles.title}>{task.title || t("tasks.kinds." + task.kind)}</span>
                        </span>
                      </Button>
                      <div className={styles.line}>
                        <span>{t("tasks.kinds." + task.kind)} · {
                          task.status === "completed" && Number.isFinite(Date.parse(task.updated_at))
                            ? <time dateTime={task.updated_at}>{when.format(new Date(task.updated_at))}</time>
                            : t("tasks.status." + task.status)
                        }</span>
                        {canRetry(task) ? (
                          <Button kind="ghost" size="sm" disabled={busy} onClick={() => void again(task)}>{t("tasks.retry")}</Button>
                        ) : isRunning(task) || needsTeacher(task) ? (
                          confirmStop === task.run_id ? (
                            <Button kind="danger" size="sm" disabled={busy} onClick={() => void stop(task)}>{t("tasks.confirmStop")}</Button>
                          ) : (
                            <Button kind="ghost" size="sm" disabled={busy} onClick={() => setConfirmStop(task.run_id)}>{t("tasks.stop")}</Button>
                          )
                        ) : null}
                      </div>
                      {reachedStepLimit(task) && <span>{t("problem.stepLimit")}</span>}
                      {needsLogin(task) && <span>{t("tasks.loginAgain")}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : preferences ? (
          <PersonalSettings preferences={preferences} busy={busy} execute={execute} activity={activity}
            instructions={instructions ?? preferences.instructions} setInstructions={setInstructions} />
        ) : <Spinner label={t("loading")} />}
        {mainSettings && (
          <div className={styles.advanced}>
            <Disclosure compact label="" panelLabel={t("advanced")} summary={t("advanced")} disabled={busy}>
              <Button kind="danger" size="sm" disabled={busy || switchingDisabled} onClick={() => {
                setRestartFailed(false);
                setTarget({ id: sessionId });
              }}>
                {t("restart")}
              </Button>
              {restartFailed && <div role="alert">{t("restartFailed")}</div>}
            </Disclosure>
            <ConfirmDialog
              danger
              open={!!target}
              title={t("restartTitle")}
              body={t("restartBody")}
              confirmLabel={t("restart")}
              cancelLabel={t("cancel")}
              confirmDisabled={switchingDisabled}
              loading={busy && !!target}
              onConfirm={confirmRestart}
              onCancel={() => { if (!posting.current) setTarget(undefined); }}
            />
          </div>
        )}
      </div>
    </ActivitySurface>
  );
}

function ActivitySurface({ docked, busy, title, close, children }: {
  docked: boolean; busy: boolean; title: string; close(): void; children: ReactNode;
}) {
  const { t } = useTranslation("agent");
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!docked) return;
    const opener = document.activeElement;
    const panel = sidebar.current;
    panel?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && (!document.activeElement || document.activeElement === document.body ||
          panel?.contains(document.activeElement))) opener.focus({ preventScroll: true });
    };
  }, [docked]);
  if (docked) {
    return (
      <aside className={styles.sidebar} aria-label={title} ref={sidebar} tabIndex={-1}
        onKeyDown={(event) => { if (event.key === "Escape" && !busy && !event.defaultPrevented) close(); }}>
        <header>
          <h2>{title}</h2>
          <Button kind="ghost" aria-label={t("tasks.close")} disabled={busy} onClick={close}>
            <Close size={18} aria-hidden />
          </Button>
        </header>
        <div className={styles.scroller}>{children}</div>
      </aside>
    );
  }
  return (
    <Dialog open placement="end" size="sm" className={styles.sheet} onClose={close}
      preventCloseOnEscape={busy} preventCloseOnClickOutside={busy}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("tasks.close")} disabled={busy} />
      </DialogBar>
      <DialogBody>{children}</DialogBody>
    </Dialog>
  );
}

function PersonalSettings({ preferences, activity, busy, execute, instructions, setInstructions }: {
  instructions: string; setInstructions(value: string): void;
  preferences: AgentPreferences; activity: AgentActivity;
  busy: boolean; execute(perform: () => Promise<void>): Promise<void>;
}) {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const save = () => execute(async () => {
    await activity.save({ instructions: instructions.trim() });
    activity.display(null);
    showToast({ kind: "success", title: t("tasks.saved") });
  });
  return (
    <div className={styles.form}>
      <TextArea label={t("tasks.instructions")} maxLength={2000} rows={5} value={instructions}
        placeholder={t("tasks.example")} onChange={(event) => setInstructions(event.target.value)} disabled={busy} />
      {preferences.token_limit > 0 && (
        <span>{t("tasks.usage", {
          used: preferences.tokens_today.toLocaleString(),
          limit: preferences.token_limit.toLocaleString(),
        })}</span>
      )}
      <Button kind="primary" disabled={busy || instructions.trim() === preferences.instructions} onClick={() => void save()}>
        {t("tasks.save")}
      </Button>
    </div>
  );
}
