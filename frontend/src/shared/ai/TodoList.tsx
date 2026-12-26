import { Checkmark, WarningAltFilled as Warning, InProgress } from "@popcornt/ui";
import styles from "./TodoList.module.scss";
import { type TodoListItemStatus } from "./todoSummary";

export function TodoStatusIcon({ status }: { status: TodoListItemStatus }) {
  if (status === "success") return <Checkmark size={14} className={styles.iconSuccess} />;
  if (status === "fail") return <Warning size={14} className={styles.iconFail} />;
  if (status === "in_progress") return <InProgress size={14} className={styles.iconProgress} />;
  return <InProgress size={14} className={styles.iconPending} />;
}
