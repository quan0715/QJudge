import { useState, type ChangeEvent, type KeyboardEvent } from "react";
import type { CopilotSessionSummary } from "@copilot";

export function useSessionRename(onRename?: (id: string, title: string) => void) {
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const cancel = () => setEditing(null);
  const commit = () => {
    const title = editing?.title.trim();
    if (editing?.id && title) onRename?.(editing.id, title);
    cancel();
  };

  return {
    id: editing?.id ?? null,
    start: (session: CopilotSessionSummary) => setEditing({ id: session.id, title: session.title || "" }),
    cancel,
    inputProps: {
      value: editing?.title ?? "",
      autoFocus: true,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        if (editing) setEditing({ ...editing, title: event.target.value });
      },
      onBlur: commit,
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") cancel();
      },
    },
  };
}
