import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { ExamTypeIllustration } from "@/features/contest/components/ExamTypeIllustration";
import { ListRow, SectionHeader } from "@/shared/ui/kit";
import { examRowDateMs, groupClassroomExams, type ClassroomExamGroup } from "../domain/classroomExamGroups";
import styles from "./ClassroomExamList.module.scss";

export type ClassroomExamRowContent = {
  meta?: ReactNode;
  trailing?: ReactNode;
  /** The trailing holds its own control, so only the title opens the exam. */
  trailingInteractive?: boolean;
  /** The trailing already says where the row goes, so the chevron would repeat it. */
  hideChevron?: boolean;
};

type Props = {
  contests: BoundContest[];
  nowMs: number;
  /** The groups to show, in order, with their headings; an empty group is skipped. */
  sections: ReadonlyArray<readonly [ClassroomExamGroup, string]>;
  emptyLabel: string;
  /** What a row says besides its date, type and name: the one part teachers and students see differently. */
  describe: (contest: BoundContest, group: ClassroomExamGroup) => ClassroomExamRowContent;
  onOpen: (contest: BoundContest) => void;
};

/**
 * A classroom's exams for teachers and students alike: one list of rows grouped by where each exam is in its
 * life. Every group uses the same row; a running exam is a band of light fill under a live heading.
 */
export function ClassroomExamList({ contests, nowMs, sections, emptyLabel, describe, onOpen }: Props) {
  const { i18n } = useTranslation("classroom");
  const monthFormat = new Intl.DateTimeFormat(i18n?.language || "zh-TW", { month: "short" });
  const groups = groupClassroomExams(contests, nowMs);
  const shown = sections.filter(([group]) => groups[group].length > 0);

  if (shown.length === 0) return <p className={styles.empty}>{emptyLabel}</p>;
  return (
    <div className={styles.groups}>
      {shown.map(([group, label]) => (
        <section key={group}>
          <SectionHeader accent={group === "running" ? "live" : undefined} count={groups[group].length}>
            {label}
          </SectionHeader>
          {groups[group].map((contest) => {
            const stamp = examRowDateMs(contest, group);
            const date = stamp === null ? null : new Date(stamp);
            const { meta, trailing, trailingInteractive = false, hideChevron = false } = describe(contest, group);
            return (
              <ListRow
                key={contest.contestId}
                month={date ? monthFormat.format(date) : ""}
                day={date ? String(date.getDate()) : "—"}
                leading={<ExamTypeIllustration type={contest.contestType} size="sm" />}
                title={contest.contestName}
                meta={meta}
                trailing={trailing}
                trailingInteractive={trailingInteractive}
                showChevron={!trailingInteractive && !hideChevron}
                highlight={group === "running"}
                onOpen={() => onOpen(contest)}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}
