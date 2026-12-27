import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { agentActivityRepository as api, type AgentTask } from "@/infrastructure/api/repositories/agentSession.repository";
import { ArrowRight, Button, TextArea } from "@/shared/ui/kit";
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
  const label = text ? t(task.result_truncated ? "tasks.readMore" : "tasks.details")
    : t("tasks.status." + task.status);
  return (
    <div className={styles.round}>
      {text && <AgentText text={text} />}
      {needsLogin(task) && <AgentText text={t("tasks.loginAgain")} />}
      {reachedStepLimit(task) && <AgentText text={t("problem.stepLimit")} />}
      {question && (
        <TaskQuestion key={task.run_id + ":" + question.pause_sequence}
          runId={task.run_id} request={question} refresh={refresh} />
      )}
      <Button className={styles.show} size="sm" kind={task.status === "awaiting_approval" ? "primary" : "ghost"}
        disabled={disabled} onClick={onOpen}>
        {t("tasks.kinds." + task.kind)} · {label}
        <ArrowRight size={16} aria-hidden />
      </Button>
    </div>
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
