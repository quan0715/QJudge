import { createContext, useContext, useEffect } from "react";
import type { PageContextSegment } from "@/core/types/chatbot.types";

export const NO_SEGMENTS: readonly PageContextSegment[] = [];

export type PublishSegment = (segment: PageContextSegment) => () => void;

export const PublishContext = createContext<PublishSegment | null>(null);
export const SegmentsContext = createContext<readonly PageContextSegment[]>(NO_SEGMENTS);

/** Registers one level of the current location; pass null when it does not apply. */
export function usePublishPageContext(segment: PageContextSegment | null): void {
  const publish = useContext(PublishContext);
  const key = segment ? JSON.stringify(segment) : null;
  useEffect(() => {
    if (!publish || key === null) return;
    return publish(JSON.parse(key) as PageContextSegment);
  }, [publish, key]);
}

export function usePageContextSegments(): readonly PageContextSegment[] {
  return useContext(SegmentsContext);
}
