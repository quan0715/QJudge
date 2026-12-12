import { createContext } from "react";

/** The active solver owns the actions. Phones have no rail, so the editor keeps them. */
export const ExamRailTarget = createContext<HTMLDivElement | null>(null);

/** Written answers have a separate group below question navigation. */
export const AnswerRailTarget = createContext<HTMLDivElement | null>(null);
