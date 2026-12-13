import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { getParticipantDisplayName } from "@/features/contest/domain/participantRoster";
import {
  Choice, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter,
  DialogSummary, DialogTitle, TextInput,
} from "@/shared/ui/kit";
import styles from "./SeatingWorkbench.module.scss";

type Props = {
  participants: ContestParticipant[];
  excluded: Set<string>;
  occupied: ReadonlySet<string>;
  disabled: boolean;
  onApply: (ids: Set<string>) => void;
  onClose: () => void;
};

export default function SeatExclusions({ participants, excluded, occupied, disabled, onApply, onClose }: Props) {
  const { t } = useTranslation("contest");
  const [selected, setSelected] = useState(excluded);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const results = participants.filter(person => !query ||
    [getParticipantDisplayName(person), person.username].some(value => value?.toLowerCase().includes(query)));
  const changed = participants.some(({ userId }) => selected.has(String(userId)) !== excluded.has(String(userId)));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  return <Dialog open onClose={onClose}>
    <DialogBar>
      <DialogTitle>{t("seating.exclusions")}</DialogTitle>
      <DialogClose label={t("common:button.close", "關閉")} />
    </DialogBar>
    <div className={styles.rosterSearch}>
      <p>{t("seating.excludeHint")}</p>
      <TextInput type="search" label={t("seating.search")} hideLabel placeholder={t("seating.search")}
        value={search} onChange={event => setSearch(event.currentTarget.value)} />
    </div>
    <DialogBody className={styles.roster}>
      {!results.length && <p role="status">{t("seating.noMatch")}</p>}
      {results.map(person => {
        const id = String(person.userId);
        const name = getParticipantDisplayName(person);
        return <Choice key={id} type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)}>
          <span>{name} {person.username !== name && <small>{person.username}</small>}</span>
          <small>{t(selected.has(id) ? "seating.excluded" : occupied.has(id) ? "seating.assigned" : "seating.pending")}</small>
        </Choice>;
      })}
    </DialogBody>
    <DialogFooter>
      <DialogCancel onClick={onClose}>{t("common:button.cancel", "取消")}</DialogCancel>
      <DialogSummary aria-live="polite">{t("seating.excludedCount", { count: selected.size })}</DialogSummary>
      <DialogAction disabled={disabled || !changed} onClick={() => onApply(selected)}>
        {t("seating.applyExclusions")}
      </DialogAction>
    </DialogFooter>
  </Dialog>;
}
