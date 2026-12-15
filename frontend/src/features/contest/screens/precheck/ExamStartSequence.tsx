import { EntryCover } from "@popcornt/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EditorReady } from "@/shared/ui/editor/EditorReady";
import { EntryAttribution, ExamEntry } from "./ExamEntryPresentation";

interface Props {
  title: string;
  coding: boolean;
  onStart: () => void;
}

// Keep the cover visible until both the animation and editor loading finish.
export function ExamStartSequence({ title, coding, onStart }: Props) {
  const { t } = useTranslation("contest");
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setEntered(true), reduced ? 0 : 1400);
    return () => window.clearTimeout(timer);
  }, []);
  const cover = (
    <ExamEntry>
      <EntryCover preparing title={t("precheck.display.preparing")} eyebrow={title} footer={<EntryAttribution />} />
    </ExamEntry>
  );
  const sequence = <>{cover}{entered && <StartOnce onStart={onStart} />}</>;
  return coding ? <EditorReady fallback={cover}>{sequence}</EditorReady> : sequence;
}

function StartOnce({ onStart }: Pick<Props, "onStart">) {
  const requested = useRef(false);
  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    onStart();
  }, [onStart]);
  return null;
}
