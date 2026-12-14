import type { ContestType } from "@/core/entities/contest.entity";
import { ChoiceListIcon, CodeBracketsIcon } from "@/shared/ui/kit";

export function ExamFormatIcon({ type, size }: { type: ContestType; size: number }) {
  const Icon = type === "paper_exam" ? ChoiceListIcon : CodeBracketsIcon;
  return <Icon size={size} data-exam-type={type} />;
}
