import { createContext } from "react";

/** The active solver owns the actions. Phones have no rail, so the editor keeps them. */
export const ExamRailTarget = createContext<HTMLDivElement | null>(null);
