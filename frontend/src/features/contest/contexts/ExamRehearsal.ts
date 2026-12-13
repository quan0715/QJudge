import { createContext, useContext } from "react";
import type { AttendancePurpose } from "@/core/entities/contest.entity";

export const ExamRehearsal = createContext<{
  home: string;
  attendance: AttendancePurpose | null;
  recordAttendance: (purpose: AttendancePurpose | null) => void;
} | null>(null);

export const useExamRehearsal = () => useContext(ExamRehearsal);
