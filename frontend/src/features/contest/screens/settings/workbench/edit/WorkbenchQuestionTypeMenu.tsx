import { useEffect, useRef, useState } from "react";
import { Add, ChevronDown, DocumentImport, GroupObjects } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import { EXAM_QUESTION_TYPE_ICON } from "@/shared/ui/examQuestionTypeVisual";
import { ToolbarSegment } from "@/shared/ui/kit";
import styles from "./WorkbenchEdit.module.scss";

export type AddMenuChoice =
  | { kind: "question"; type: ExamQuestionType }
  | { kind: "group" }
  | { kind: "bank" };

const DEFAULT_NAMES: Record<ExamQuestionType, string> = {
  single_choice: "單選題",
  multiple_choice: "多選題",
  true_false: "是非題",
  short_answer: "簡答題",
  essay: "問答題",
};

const DEFAULT_HINTS: Record<ExamQuestionType, string> = {
  single_choice: "學生擇一作答・系統自動計分",
  multiple_choice: "學生可複選・系統自動計分",
  true_false: "是非二選一・系統自動計分",
  short_answer: "短句作答・考後對照參考答案批改",
  essay: "申論長文・考後由教師或 AI 輔助批改",
};

export function WorkbenchQuestionTypeMenu({
  onAdd,
  questionsOnly = false,
  label,
  value,
  allowedTypes,
  disabled = false,
  fullWidth = false,
  toolbar = false,
}: {
  onAdd(choice: AddMenuChoice): void;
  questionsOnly?: boolean;
  label?: string;
  value?: ExamQuestionType;
  allowedTypes?: ExamQuestionType[];
  disabled?: boolean;
  fullWidth?: boolean;
  /** A square bar button with only the add icon, as tall as the bar it sits in. */
  toolbar?: boolean;
}) {
  const { t } = useTranslation("contest");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const types: readonly ExamQuestionType[] = allowedTypes ?? [
    "single_choice",
    "multiple_choice",
    "true_false",
    "short_answer",
    "essay",
  ];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const ValueIcon = value ? EXAM_QUESTION_TYPE_ICON[value] : null;
  const triggerLabel = value
    ? t(`common:questionType.label.${value}`, DEFAULT_NAMES[value])
    : (label ?? t("workbench.edit.addQuestion", "新增題目"));

  const pick = (choice: AddMenuChoice) => {
    setOpen(false);
    onAdd(choice);
  };

  return (
    <div
      ref={wrapRef}
      className={[styles.menuWrap, fullWidth ? styles.menuWrapFull : "", toolbar ? styles.menuWrapBar : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {toolbar ? (
        <ToolbarSegment
          square
          buttonRef={triggerRef}
          disabled={disabled}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={triggerLabel}
          title={triggerLabel}
          onClick={() => setOpen((prev) => !prev)}
        >
          <Add size={20} aria-hidden="true" />
        </ToolbarSegment>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="menu"
          aria-expanded={open}
          className={[styles.menuTrigger, fullWidth ? styles.menuTriggerFull : ""]
            .filter(Boolean)
            .join(" ")}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={styles.menuTriggerLabel}>
            {ValueIcon && <ValueIcon size={15} aria-hidden="true" />}
            <span>{triggerLabel}</span>
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}

      {open && !disabled && (
        <div role="menu" aria-label={triggerLabel} className={styles.menuPopover}>
          {types.map((type) => {
            const TypeIcon = EXAM_QUESTION_TYPE_ICON[type];
            const name = t(`common:questionType.label.${type}`, DEFAULT_NAMES[type]);
            const hint = t(`workbench.edit.typeHints.${type}`, DEFAULT_HINTS[type]);
            return (
              <button
                key={type}
                type="button"
                role="menuitem"
                aria-label={name}
                className={styles.menuItem}
                onClick={() => pick({ kind: "question", type })}
              >
                <span className={styles.menuItemIcon} aria-hidden="true">
                  <TypeIcon size={15} />
                </span>
                <span className={styles.menuItemCopy} aria-hidden="true">
                  <span className={styles.menuItemTitle}>{name}</span>
                  {!questionsOnly && <span className={styles.menuItemHint}>{hint}</span>}
                </span>
              </button>
            );
          })}

          {!questionsOnly && (
            <>
              <div className={styles.menuDivider} role="separator" />
              <button
                type="button"
                role="menuitem"
                aria-label={t("workbench.edit.addGroup", "題組")}
                className={styles.menuItem}
                onClick={() => pick({ kind: "group" })}
              >
                <span className={styles.menuItemIcon} aria-hidden="true">
                  <GroupObjects size={15} />
                </span>
                <span className={styles.menuItemCopy} aria-hidden="true">
                  <span className={styles.menuItemTitle}>
                    {t("workbench.edit.addGroup", "題組")}
                  </span>
                </span>
              </button>
              <div className={styles.menuDivider} role="separator" />
              <button
                type="button"
                role="menuitem"
                aria-label={t("workbench.edit.importBank", "從題庫匯入…")}
                className={styles.menuItem}
                onClick={() => pick({ kind: "bank" })}
              >
                <span className={styles.menuItemIcon} aria-hidden="true">
                  <DocumentImport size={15} />
                </span>
                <span className={styles.menuItemCopy} aria-hidden="true">
                  <span className={styles.menuItemTitle}>
                    {t("workbench.edit.importBank", "從題庫匯入…")}
                  </span>
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
