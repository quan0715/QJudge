import { createContext, useContext } from "react";

export type Destination = (path: string) => void;
export const CreationContext = createContext<((go: Destination) => void) | null>(null);

export function useClassroomCreation() {
  const start = useContext(CreationContext);
  if (!start) throw new Error("Classroom creation requires a teacher workspace");
  return start;
}
