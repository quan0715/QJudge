import { createContext } from "react";

/** The active solver owns the actions. Phones have no rail, so the editor keeps them. */
export const CodingRailTarget = createContext<HTMLDivElement | null>(null);
