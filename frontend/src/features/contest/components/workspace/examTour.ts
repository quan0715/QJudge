import { driver, type DriveStep } from "driver.js";
import type { TFunction } from "i18next";
import "driver.js/dist/driver.css";
import styles from "./StudentExamWorkspace.module.scss";

export function buildExamTourSteps(root: HTMLElement, t: TFunction, coding: boolean, entry = false): DriveStep[] {
  const ids = entry ? ["clock", "questions", "answer", "hand-in"] : ["clock", "hand-in", "questions", "answer", "rail", "writing", "tools"];
  return ids.flatMap(id => {
    const selector = id === "questions" ? '[data-exam-tour="questions"], button[aria-controls][aria-expanded][data-square]' : '[data-exam-tour="' + id + '"]';
    const element = Array.from(root.querySelectorAll<HTMLElement>(selector)).find(el =>
      !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.getClientRects().length);
    if (!element) return [];
    if (entry) {
      const stop = id === "clock" ? "timer" : id === "questions" ? "nav" : id === "hand-in" ? "tools" : "answer";
      const hint = coding && stop === "answer" ? "coding" : stop;
      return [{ element, popover: { title: t("precheck.tour." + stop), description: t("precheck.tour." + hint + "Hint") } }];
    }
    const description = id === "rail" && !coding
      ? t("studentWorkspace.tour.paperRail", "標記待複查、切換上一題或下一題，也可以查看考試說明。")
      : id === "answer" && coding
      ? t("precheck.tour.codingHint")
      : t("studentWorkspace.tour." + (id === "answer" ? "paper" : id));
    return [{ element, popover: { description } }];
  });
}

export function startExamTour(root: HTMLElement, t: TFunction, coding: boolean) {
  const steps = buildExamTourSteps(root,t,coding);
  if (!steps.length) return;
  const tour = driver({steps, animate:false, smoothScroll:false, disableActiveInteraction:true, overlayClickBehavior:"none",
    allowClose:true, showProgress:true, showButtons:["previous","next","close"], progressText:"{{current}} / {{total}}",
    popoverClass:styles.tour, nextBtnText:t("workspace.tour.next"), prevBtnText:t("workspace.tour.previous"),
    doneBtnText:t("workspace.tour.done"), closeBtnLabel:t("workspace.tour.close")});
  tour.drive();
  return tour;
}
