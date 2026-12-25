import type { ComponentProps } from "react";
import { MarkdownInput } from "@/shared/ui/markdown";

export function ProblemMarkdownEditor(props: ComponentProps<typeof MarkdownInput>) {
  return <MarkdownInput {...props} fullscreen />;
}
