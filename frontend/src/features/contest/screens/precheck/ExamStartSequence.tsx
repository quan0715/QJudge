import { EditorReady } from "@/shared/ui/editor/EditorReady";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { driver } from "driver.js";
import { useTranslation } from "react-i18next";
import { buildExamTourSteps } from "../../components/workspace/examTour";
import { ExamTourPreview } from "./ExamTourPreview";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";
import "./ExamStartSequence.scss";

interface Props {
  title: string;
  coding: boolean;
  starting: boolean;
  minutes?: number | null;
  onStart: () => void;
}

export function ExamStartSequence(props: Props) {
  const sequence = <StartSequence {...props} />;
  return props.coding ? <EditorReady>{sequence}</EditorReady> : sequence;
}

function StartSequence({ title, coding, starting, onStart, minutes }: Props) {
  const { t } = useTranslation("contest");
  const [phase, setPhase] = useState<"prepare" | "ask" | "tour" | "ready">("prepare");
  const root = useRef<HTMLDivElement>(null);
  const latestStart = useRef(onStart);
  const requested = useRef(false);
  const begin = useCallback(() => {
    if (requested.current) return;
    requested.current = true;
    latestStart.current();
  }, []);
  useEffect(() => {
    latestStart.current = onStart;
  }, [onStart]);
  useEffect(() => {
    const timer = setTimeout(() => setPhase("ask"), 4000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (phase !== "tour" || starting) return;
    let active = true;
    let tour: ReturnType<typeof driver> | undefined;
    const timer = setTimeout(() => {
      const steps = root.current ? buildExamTourSteps(root.current, t, coding, true) : [];
      const last = steps.at(-1);
      if (!last) {
        setPhase("ready");
        return;
      }
      last.popover = {
        ...last.popover,
        onNextClick: (_element, _step, { driver: instance }) => {
          if (!active) return;
          active = false;
          instance.destroy();
          begin();
        },
      };
      tour = driver({
        steps,
        showProgress: true,
        progressText: "{{current}} / {{total}}",
        nextBtnText: t("workspace.tour.next"),
        prevBtnText: t("workspace.tour.previous"),
        doneBtnText: t("precheck.tour.skip"),
        popoverClass: "edu-entry-tour",
        stagePadding: 4,
        stageRadius: 6,
        smoothScroll: true,
        disableActiveInteraction: true,
        animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        // Dismissal (including Escape) is never consent to start a timed attempt.
        onDestroyStarted: (_element, _step, { driver: instance }) => {
          if (!active) return;
          active = false;
          instance.destroy();
          setPhase("ready");
        },
      });
      tour.drive();
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      tour?.destroy();
    };
  }, [phase, coding, starting, t, begin]);

  if (phase === "prepare" || starting)
    return (
      <main className={styles.page}>
        <div className={styles.welcome}>
          <div className={`${styles.welcomeContent} ${styles.preparing}`}>
            <div role="status">
              <ExamStepTitle title={t("precheck.display.preparing")} />
            </div>
            <p>{title}</p>
            <ExamPreferences inline />
            <div className={styles.attribution}>
              <BrandLockup size={16} />
            </div>
          </div>
        </div>
      </main>
    );

  const notice = minutes ? t("individual.submitRule", { minutes }) : null;
  if (phase === "tour") return (
    <div ref={root} className="edu-entry-demo">
      <ExamTourPreview coding={coding} title={title} />
    </div>
  );

  return (
    <main className={styles.page}>
      <div className={styles.welcome}>
        <div className={styles.welcomeContent}>
          <ExamStepTitle title={title} />
          {notice && <p>{notice}</p>}
          <div className="edu-entry-options">
            <Button onClick={() => setPhase("tour")}>{t("precheck.tour.watch")}</Button>
            <Button kind="primary" onClick={begin}>{t("precheck.tour.skip")}</Button>
          </div>
        </div>
      </div>
      {phase === "ask" && (
        <Dialog open size="sm" preventCloseOnClickOutside onClose={() => setPhase("ready")}>
          <DialogBar>
            <DialogTitle>{t("precheck.tour.ask")}</DialogTitle>
            <DialogClose label={t("common:button.close")} />
          </DialogBar>
          {notice && <DialogBody>{notice}</DialogBody>}
          <DialogFooter>
            <DialogCancel onClick={begin}>{t("precheck.tour.skip")}</DialogCancel>
            <DialogAction onClick={() => setPhase("tour")}>{t("precheck.tour.watch")}</DialogAction>
          </DialogFooter>
        </Dialog>
      )}
    </main>
  );
}
