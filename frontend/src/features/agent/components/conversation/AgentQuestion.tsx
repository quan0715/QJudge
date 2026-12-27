import type { CopilotQuestionRequest } from "@copilot";
import { Button } from "@/shared/ui/kit";
import { AgentText } from "./AgentMessage";
import styles from "./Conversation.module.scss";

interface AgentQuestionProps {
  request: CopilotQuestionRequest;
  disabled: boolean;
  pendingText?: string | null;
  onAnswer(answer: string): void;
}

/** What the agent wants to know. Its options are shortcuts; the input takes any other answer. */
export function AgentQuestion({ request, disabled, pendingText, onAnswer }: AgentQuestionProps) {
  return (
    <>
      <AgentText text={request.question} />
      {request.options && request.options.length > 0 && (
        <div className={styles.options}>
          {request.options.map((option) => (
            <Button
              key={option}
              kind={pendingText === option ? "primary" : undefined}
              aria-busy={pendingText === option || undefined}
              disabled={disabled}
              onClick={() => onAnswer(option)}
            >
              {option}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
