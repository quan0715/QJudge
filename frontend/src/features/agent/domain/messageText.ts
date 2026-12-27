import type { CopilotMessage, CopilotTextPart } from "@copilot";

export function messageText(message: CopilotMessage): string {
  return message.parts
    .filter((part): part is CopilotTextPart => part.type === "text")
    .map(({ text }) => text)
    .join("");
}
