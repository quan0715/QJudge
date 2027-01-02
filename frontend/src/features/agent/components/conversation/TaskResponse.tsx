import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { agentActivityRepository as api, type AgentTask } from "@/infrastructure/api/repositories/agentSession.repository";
import { ArrowRight, Button, TextArea } from "@/shared/ui/kit";
import { useAgentActivity } from "../../contexts/agentActivity";
import { useAgentSession } from "../../contexts/agentSession";
import { needsLogin, reachedStepLimit, type TaskReply } from "../../domain/tasks";
import { AgentQuestion } from "./AgentQuestion";
import { AgentText, TeacherText } from "./AgentMessage";
import styles from "./Conversation.module.scss";

interface TaskResponseProps extends TaskReply {
  disabled: boolean;
  onOpen(): void;
  refresh(): void;
}

export function TaskResponse({ task, text, disabled, onOpen, refresh }: TaskResponseProps) {
  const { t } = useTranslation("agent");
  const question = task.status === "awaiting_user_answer" ? task.pending_question : null;
  const approval = task.status === "awaiting_approval";
  const open = approval || task.result_truncated || (task.status === "awaiting_user_answer" && !question);
  if (task.status === "failed") return <FailedTask task={task} />;
  if (!text && !question && !open) return null;
  return (
    <div className={styles.round}>
      {text && <AgentText text={text} />}
      {question && (
        <TaskQuestion key={question.pause_sequence}
          runId={task.run_id} request={question} refresh={refresh} />
      )}
      {open && (
        <Button className={styles.show} size="sm" kind={approval ? "primary" : "ghost"}
          disabled={disabled} onClick={onOpen}>
          {task.result_truncated ? t("tasks.readMore") :
            t("tasks.kinds." + task.kind) + " · " + t("tasks.status." + task.status)}
          <ArrowRight size={16} aria-hidden />
        </Button>
      )}
    </div>
  );
}

function FailedTask({ task }: { task: AgentTask }) {
  const { t } = useTranslation("agent");
  return (
    <div className={styles.failed}>
      <span>{task.title || t("tasks.kinds." + task.kind)} · {t("tasks.status.failed")}</span>
      <RetryTask task={task} />
      {needsLogin(task) && <span>{t("tasks.loginAgain")}</span>}
      {reachedStepLimit(task) && <span>{t("problem.stepLimit")}</span>}
    </div>
  );
}

export function RetryTask({ task }: { task: AgentTask }) {
  const { t } = useTranslation("agent");
  const activity = useAgentActivity();
  const { hold, reopen } = useAgentSession();
  const [state, setState] = useState<"ready" | "pending" | "error">("ready");
  const posting = useRef(false);
  const retry = async () => {
    if (posting.current || !activity) return;
    const release = hold();
    posting.current = true;
    setState("pending");
    try {
      await activity.retry(task);
      if (activity.currentId === task.session_id) reopen();
    } catch {
      posting.current = false;
      setState("error");
      activity.refresh();
    } finally {
      release();
    }
  };
  return (
    <>
      <Button kind="ghost" size="sm" disabled={state === "pending"}
        aria-busy={state === "pending"} onClick={() => void retry()}>
        {t("tasks.retry")}
      </Button>
      {state === "error" && <span role="alert">{t("tasks.error")}</span>}
    </>
  );
}

/** Answer this precise pause without changing the main composer, stream or draft. */
function TaskQuestion({ runId, request, refresh }: {
  runId: string;
  request: NonNullable<AgentTask["pending_question"]>;
  refresh(): void;
}) {
  const { t } = useTranslation("agent");
  const { hold } = useAgentSession();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const posting = useRef(false);
  const submit = async (answer: string) => {
    if (posting.current || !answer.trim()) return;
    posting.current = true;
    setPending(answer);
    setFailed(false);
    const release = hold();
    try {
      await api.answer(runId, answer, request.pause_sequence);
    } catch {
      posting.current = false;
      setPending(null);
      setFailed(true);
    } finally {
      release();
      refresh();
    }
  };
  const options = request.options ?? [];
  return (
    <>
      <AgentQuestion
        request={{ question: request.question, input: request.input_type, options }}
        disabled={!!pending}
        pendingText={pending}
        onAnswer={(answer) => void submit(answer)}
      />
      {pending ? <TeacherText text={pending} /> : !options.length && (
        <>
          <TextArea label={t("tasks.answer")} rows={2} value={text}
            onChange={(event) => setText(event.target.value)} />
          <Button className={styles.show} size="sm" disabled={!text.trim()} onClick={() => void submit(text.trim())}>
            {t("tasks.answer")}
          </Button>
        </>
      )}
      {failed && <span role="alert">{t("tasks.error")}</span>}
    </>
  );
}
