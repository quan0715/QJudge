import { useEffect, useRef, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Edit } from "@popcornt/ui";
import { StatusIndicator, ToolbarSegment } from "@/shared/ui/kit";
import styles from "./Workspace.module.scss";

/** The state of a question; at most one is shown. */
export type QuestionMark = "finding" | "pending" | "decided";

export interface StripItem {
  id: string;
  /** What stands in the strip, such as the number. */
  label: string;
  name: string;
  mark: QuestionMark | null;
}

interface QuestionStripProps {
  items: readonly StripItem[];
  selectedId: string | null;
  onSelect(id: string): void;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

const MARK_NAMES = {
  finding: "workspace.findings",
  pending: "review.pending",
  decided: "review.decided",
} as const;

const MARK_ICONS = {
  finding: <StatusIndicator iconOnly tone="warning" />,
  pending: <StatusIndicator iconOnly tone="accent" icon={Edit} />,
  decided: <StatusIndicator iconOnly tone="success" />,
};

export function QuestionStrip({ items, selectedId, onSelect }: QuestionStripProps) {
  const { t } = useTranslation("agent");
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (selectedId === null) return;
    // jsdom has no scrollIntoView.
    buttonsRef.current.get(selectedId)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selectedId]);

  const moveBy = (event: KeyboardEvent) => {
    // Those are the browser's own, such as Alt+Left for Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = STEPS[event.key];
    const focused = items.findIndex(({ id }) => buttonsRef.current.get(id) === event.target);
    const next = step && focused >= 0 ? items[focused + step] : undefined;
    if (!next) return;
    event.preventDefault();
    buttonsRef.current.get(next.id)?.focus();
    onSelect(next.id);
  };

  return (
    <nav className={styles.strip} aria-label={t("workspace.questions")} onKeyDown={moveBy}>
      {items.map(({ id, label, name, mark }, index) => (
        <ToolbarSegment
          key={id}
          ref={(button) => {
            if (button) buttonsRef.current.set(id, button);
            return () => {
              buttonsRef.current.delete(id);
            };
          }}
          selected={id === selectedId}
          tabIndex={id === selectedId || (selectedId === null && index === 0) ? 0 : -1}
          aria-label={mark ? t("workspace.marked", { name, mark: t(MARK_NAMES[mark]) }) : name}
          onClick={() => onSelect(id)}
        >
          {label}
          {mark && MARK_ICONS[mark]}
        </ToolbarSegment>
      ))}
    </nav>
  );
}
