import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { PageContextSegment, PageContextSegmentType } from "@/core/types/chatbot.types";
import { NO_SEGMENTS, type PublishSegment, PublishContext, SegmentsContext } from "./PageContext";

const SEGMENT_ORDER: readonly PageContextSegmentType[] = [
  "classroom",
  "contest",
  "problem",
];
type SegmentRegistry = Partial<Record<PageContextSegmentType, PageContextSegment>>;

/** Collects where the user currently is so assistive features can describe it. */
export function PageContextProvider({ children }: { children: ReactNode }) {
  const [registry, setRegistry] = useState<SegmentRegistry>({});

  const publish = useCallback<PublishSegment>((segment) => {
    setRegistry((current) => ({ ...current, [segment.type]: segment }));
    return () =>
      setRegistry((current) => {
        if (current[segment.type] !== segment) return current;
        const next = { ...current };
        delete next[segment.type];
        return next;
      });
  }, []);

  const segments = useMemo(() => {
    const ordered = SEGMENT_ORDER.flatMap((type) => registry[type] ?? []);
    return ordered.length > 0 ? ordered : NO_SEGMENTS;
  }, [registry]);

  return (
    <PublishContext.Provider value={publish}>
      <SegmentsContext.Provider value={segments}>{children}</SegmentsContext.Provider>
    </PublishContext.Provider>
  );
}
