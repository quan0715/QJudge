import { createContext, useContext } from "react";

interface PageContextAttachmentValue {
  /** Chip text; null when nothing is attached to the next message. */
  label: string | null;
  dismiss(): void;
  /** Run metadata for the message being sent; re-arms attachment afterwards. */
  takeRunMetadata(): Record<string, unknown>;
}

const NO_ATTACHMENT: PageContextAttachmentValue = {
  label: null,
  dismiss: () => undefined,
  takeRunMetadata: () => ({}),
};

export const PageContextAttachmentContext =
  createContext<PageContextAttachmentValue>(NO_ATTACHMENT);

export function usePageContextAttachment(): PageContextAttachmentValue {
  return useContext(PageContextAttachmentContext);
}
