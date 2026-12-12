import type {
  ExamPaperSection,
  ExamQuestionGroup,
} from "@/core/entities/contest.entity";

export interface ExamQuestionPresentation {
  group?: ExamQuestionGroup;
  showGroupStem: boolean;
}

export function buildQuestionPresentationById(
  sections: ExamPaperSection[],
): Map<string, ExamQuestionPresentation> {
  const presentationById = new Map<string, ExamQuestionPresentation>();

  for (const section of sections) {
    if (section.kind === "flat") {
      presentationById.set(section.item.id, {
        group: undefined,
        showGroupStem: false,
      });
      continue;
    }

    section.items.forEach((question) => {
      presentationById.set(question.id, {
        group: section.group,
        showGroupStem: true,
      });
    });
  }

  return presentationById;
}
