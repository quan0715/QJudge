import { CommandPalette } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { StatusIndicator } from "@/shared/ui/kit";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import { getParticipantDisplayName } from "@/features/contest/domain/participantRoster";
import { useContestAdmin } from "../../../contexts";

type Props = {
  /** The roster is passed along as the list to walk through from the opened student. */
  onSelect: (studentId: string, order: readonly string[]) => void;
  onClose: () => void;
};

/** Finds one student of the exam by name, username or email. */
export function StudentSpotlight({ onSelect, onClose }: Props) {
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale } = useContestAdmin();
  const unavailable = !participantsLoaded && participantsStale;
  return (
    <CommandPalette
      open
      variant="spotlight"
      size="lg"
      onClose={onClose}
      label={t("examWorkspace.spotlight.open")}
      searchLabel={t("examWorkspace.spotlight.hint")}
      loading={!participantsLoaded && !unavailable}
      loadingLabel={t("examWorkspace.students.loading")}
      emptyLabel={t(unavailable ? "examWorkspace.spotlight.loadFailed" : "examWorkspace.spotlight.noMatch")}
      commands={participants.map((participant) => {
        const name = getParticipantDisplayName(participant);
        return {
          id: String(participant.userId),
          label: name,
          description: name === participant.username ? undefined : participant.username,
          keywords: [name.replace(/\s+/g, ""), participant.email].filter(Boolean).join("\n"),
          trailing: <StatusIndicator {...EXAM_STATUS[participant.examStatus]}>{t("examStatus." + participant.examStatus)}</StatusIndicator>,
          onSelect: () => onSelect(String(participant.userId), participants.map((each) => String(each.userId))),
        };
      })}
    />
  );
}
