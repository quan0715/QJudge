import { useEffect, useRef, useState } from "react";
import { Dialog, DialogAction, DialogBar, DialogCancel, DialogClose, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { Button } from "@carbon/react";
import { List, Time } from "@carbon/icons-react";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import { useTranslation } from "react-i18next";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import { ExamShell } from "@/shared/layout/ExamShell";
import { SolverLayout } from "@/shared/layout/SolverLayout";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { ExamQuestionCard } from "../../components/exam/ExamQuestionCard";
import { ExamQuestionList } from "../../components/layout/ExamQuestionList";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";
import "./ExamStartSequence.scss";

interface Props {
  title: string;
  coding: boolean;
  starting: boolean;
  onStart: () => void;
}

export function ExamStartSequence({ title, coding, starting, onStart }: Props) {
  const { t } = useTranslation("contest");
  const [phase, setPhase] = useState<"prepare" | "ask" | "tour">("prepare");
  const root = useRef<HTMLDivElement>(null);
  const latestStart = useRef(onStart);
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
      const steps: DriveStep[] = [];
      for (const stop of ["timer", "nav", "answer", "tools"] as const) {
        const target = Array.from(
          root.current?.querySelectorAll<HTMLElement>(
            `[data-demo="${stop}"]`,
          ) ?? [],
        ).find((el) => el.getClientRects().length > 0);
        if (target)
          steps.push({
            element: target,
            popover: {
              title: t(`precheck.tour.${stop}`),
              description: t(
                `precheck.tour.${coding && stop === "answer" ? "coding" : stop}Hint`,
              ),
              side: stop === "answer" ? "left" : "bottom",
            },
          });
      }
      if (!steps.length) {
        latestStart.current();
        return;
      }
      tour = driver({
        steps,
        showProgress: true,
        progressText: "{{current}} / {{total}}",
        nextBtnText: t("workspace.tour.next"),
        prevBtnText: t("workspace.tour.previous"),
        doneBtnText: t("precheck.tour.skip"),
        popoverClass: "edu-entry-tour",
        stagePadding: 4,
        stageRadius: 0,
        smoothScroll: true,
        disableActiveInteraction: true,
        animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        // A student can finish before Driver has committed its first animated
        // step. In that case Driver skips onDestroyed, but still requests teardown.
        onDestroyStarted: (_element, _step, { driver: instance }) => {
          if (!active) return;
          active = false;
          instance.destroy();
          latestStart.current();
        },
      });
      tour.drive();
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      tour?.destroy();
    };
  }, [phase, coding, starting, t]);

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

  const prompt = t(
    coding ? "precheck.tour.codePrompt" : "precheck.tour.prompt",
  );
  const question: ExamQuestion = {
    id: "demo",
    contestId: "demo",
    questionType: "true_false",
    prompt,
    options: [],
    explanation: "",
    score: 1,
    order: 0,
    createdAt: "",
    updatedAt: "",
  };
  return (
    <div ref={root} className="edu-entry-demo">
      <ExamShell
        navigationCollapsed={false}
        header={
          <>
            <strong>{t("precheck.tour.demo")}</strong>
            <span data-demo="nav" className="edu-entry-demo__mobile">
              <List size={16} />
              {t("precheck.tour.nav")}
            </span>
            <span data-demo="timer">
              <Time size={16} /> --:--
            </span>
            <span data-demo="tools">
              <Button size="sm" tabIndex={-1}>
                {t("answering.submit.button")}
              </Button>
            </span>
          </>
        }
        navigation={
          <div data-demo="nav">
            <ExamQuestionList
              items={
                coding
                  ? [
                      {
                        kind: "coding",
                        data: {
                          id: "demo",
                          problemId: "demo",
                          label: "A",
                          title: prompt,
                        },
                      },
                    ]
                  : [{ kind: "question", data: question }]
              }
              activeIndex={0}
              answeredIds={new Set()}
              onSelect={() => {}}
              collapsed={false}
            />
          </div>
        }
      >
        <div data-demo="answer" className="edu-entry-demo__answer">
          {coding ? (
            <SolverLayout
              statementTitle={t("precheck.tour.demo")}
              renderStatementContent={() => <p>{prompt}</p>}
              editorPanel={
                <pre>
                  <code>print(1 + 2)</code>
                </pre>
              }
            />
          ) : (
            <ExamQuestionCard
              layout="workspace"
              question={question}
              index={0}
              readOnly
            />
          )}
        </div>
      </ExamShell>
      {phase === "ask" && (
        <Dialog open size="sm" preventCloseOnClickOutside onClose={onStart}>
          <DialogBar>
            <DialogTitle>{t("precheck.tour.ask")}</DialogTitle>
            <DialogClose label={t("common:button.close")} />
          </DialogBar>
          <DialogFooter>
            <DialogCancel onClick={onStart}>{t("precheck.tour.skip")}</DialogCancel>
            <DialogAction onClick={() => setPhase("tour")}>{t("precheck.tour.watch")}</DialogAction>
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}
