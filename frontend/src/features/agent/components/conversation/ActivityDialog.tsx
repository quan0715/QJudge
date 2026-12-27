import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChatRunStatus } from "@/core/types/chatbot.types";
import {
  agentActivityRepository as api,
  type AgentPreferences, type AgentTask,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { useToast } from "@/shared/contexts";
import {
  Button, ChevronRight, ConfirmDialog, Dialog, DialogBar, DialogBody, DialogClose, Disclosure,
  DialogTitle, Spinner, StatusIndicator, TextArea, type StatusTone,
} from "@/shared/ui/kit";
import { useAgentSession } from "../../contexts/agentSession";
import { useAgentActivity, type AgentActivity } from "../../contexts/agentActivity";
import { canRetry, isRunning, needsLogin, needsTeacher, reachedStepLimit } from "../../domain/tasks";
import type { Workspace } from "../../hooks/useWorkspace";
import styles from "./Activity.module.scss";

const tones: Record<ChatRunStatus, StatusTone> = {
  running: "accent", queued: "neutral", awaiting_approval: "warning", awaiting_user_answer: "warning",
  completed: "success", failed: "danger", cancelled: "neutral",
};

interface Props {
  workspace: Pick<Workspace, "leave">;
  switchingDisabled: boolean;
  sessionId: string | null;
}

export function ActivityDialog({ workspace, switchingDisabled, sessionId }: Props) {
  const activity = useAgentActivity();
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { reopen, hold, restart } = useAgentSession();
  // Keep the identity we actually showed the teacher, even if another tab starts over.
  const [target, setTarget] = useState<{ id: string | null }>();
  const [restartFailed, setRestartFailed] = useState(false);
  const [confirmStop, setConfirmStop] = useState<string>();
  const [busy, setBusy] = useState(false);
  const posting = useRef(false);
  const previous = useRef<{ key: string; id: string } | null>(null);
  const requestId = (key: string) => {
    if (previous.current?.key !== key) previous.current = { key, id: crypto.randomUUID() };
    return previous.current.id;
  };
  if (!activity?.panel) return null;
  const { tasks, display, panel, preferences, retried } = activity;
  const execute = async (perform: () => Promise<void>, onError?: () => void) => {
    if (posting.current) return;
    const release = hold();
    posting.current = true;
    setBusy(true);
    try {
      await perform();
      previous.current = null;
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
    const next = await api.retry(task.session_id, requestId(task.run_id));
    retried(next);
    if (next.session_id === activity.currentId) reopen();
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
  const rows = [...tasks].sort((a, b) => Number(needsTeacher(b)) - Number(needsTeacher(a))
    || Number(isRunning(b)) - Number(isRunning(a)) || b.updated_at.localeCompare(a.updated_at));
  return (
    <Dialog open onClose={() => display(null)} size="sm"
      preventCloseOnEscape={busy} preventCloseOnClickOutside={busy}>
      <DialogBar>
        <DialogTitle>{t("tasks." + panel)}</DialogTitle>
        <DialogClose label={t("tasks.close")} disabled={busy} />
      </DialogBar>
      <DialogBody>
        {error ? (
          <Button onClick={activity.refresh}>{t("tasks.refresh")}</Button>
        ) : panel === "tasks" ? (
          <div className={styles.form}>
            {activity.loading && <Spinner label={t("loading")} />}
            {!activity.loading && !tasks.length && <span>{t("tasks.empty")}</span>}
            <ul className={styles.list}>
              {rows.map((task) => (
                <li key={task.session_id}>
                  <Button className={styles.item} kind="ghost" disabled={busy || switchingDisabled}
                    aria-current={task.session_id === activity.currentId || undefined} onClick={() => visit(task)}>
                    <span>{task.title || t("tasks.kinds." + task.kind)}</span>
                    <ChevronRight size={16} aria-hidden />
                  </Button>
                  <div className={styles.line}>
                    <StatusIndicator tone={tones[task.status]}>{t("tasks.status." + task.status)}</StatusIndicator>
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
          </div>
        ) : preferences ? (
          <PersonalSettings preferences={preferences} busy={busy} execute={execute} activity={activity} />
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
      </DialogBody>
    </Dialog>
  );
}

function PersonalSettings({ preferences, activity, busy, execute }: {
  preferences: AgentPreferences; activity: AgentActivity;
  busy: boolean; execute(perform: () => Promise<void>): Promise<void>;
}) {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const [instructions, setInstructions] = useState(preferences.instructions);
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
