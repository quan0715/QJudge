/** The name the teacher's settings page gives its student preview frame; it stays with the frame as it moves. */
export const EXAM_PREVIEW_FRAME = "qjudge-exam-preview";

/** True inside the teacher's preview frame, where the student pages offer no way out to the rest of the site. */
export function isInExamPreviewFrame(): boolean {
  return typeof window !== "undefined" && window.name === EXAM_PREVIEW_FRAME;
}
