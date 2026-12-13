import type { ContestType } from "@/core/entities/contest.entity";
import styles from "./ExamTypeIllustration.module.scss";

type ExamTypeIllustrationProps = {
  type: ContestType;
  size?: "xs" | "sm" | "md" | "lg";
  tone?: "neutral" | "entry";
  className?: string;
};

/** Minimal monochrome line-art mark distinguishing coding exams (prompt + lines) from paper exams (ruled lines + check). */
export function ExamTypeIllustration({
  type,
  size = "md",
  tone = "neutral",
  className,
}: ExamTypeIllustrationProps) {
  return (
    <svg
      viewBox="0 0 32 24"
      className={[styles.root, className].filter(Boolean).join(" ")}
      data-exam-type={type}
      data-size={size}
      data-tone={tone}
      aria-hidden="true"
    >
      {type === "coding" ? (
        <>
          <path d="M5.5 7.5 L11 12 L5.5 16.5" vectorEffect="non-scaling-stroke" />
          <line x1="14.5" y1="7.5" x2="26.5" y2="7.5" vectorEffect="non-scaling-stroke" />
          <line x1="14.5" y1="12" x2="23.5" y2="12" vectorEffect="non-scaling-stroke" />
          <line x1="14.5" y1="16.5" x2="23" y2="16.5" vectorEffect="non-scaling-stroke" />
        </>
      ) : (
        <>
          <line x1="5.5" y1="6.5" x2="25" y2="6.5" vectorEffect="non-scaling-stroke" />
          <line x1="5.5" y1="12" x2="21.5" y2="12" vectorEffect="non-scaling-stroke" />
          <line x1="5.5" y1="17.5" x2="14.5" y2="17.5" vectorEffect="non-scaling-stroke" />
          <path d="M18.5 16 L21.2 18.8 L26.8 12.6" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}
