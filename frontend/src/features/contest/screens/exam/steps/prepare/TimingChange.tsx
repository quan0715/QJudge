import { PersonalLength } from "@/features/contest/components/schedule/ExamLengthChoices";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose,
  DialogFooter, DialogTitle, WordChoices,
} from "@/shared/ui/kit";
import styles from "./PrepareOverview.module.scss";

type Timing = "sync" | "async";

interface TimingChangeProps {
  flexible: boolean;
  /** Students can already see the exam, so a switch is confirmed first; a draft switches at once. */
  confirm: boolean;
  /** The time each student gets when a draft turns flexible; the teacher changes it right below. */
  defaultMinutes: number;
  endInput: string;
  busy: boolean;
  /** A student has started, so the timing can no longer change. */
  disabled?: boolean;
  onChange: (minutes: number | null) => Promise<string | null>;
}

/** Fixed or flexible timing, picked in place like any other setting of the exam. */
export function TimingChange({ flexible, confirm, defaultMinutes, endInput, busy, disabled, onChange }: TimingChangeProps) {
  const { t } = useTranslation("contest");
  const { t: common } = useTranslation("common");
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const valid = Number.isSafeInteger(Number(minutes)) && Number(minutes) > 0;
  const title = flexible
    ? t("individual.toFixed", "改為固定時段")
    : t("individual.toFlexible", "改為彈性時段");
  const time = endInput.replace("T", " ");
  const close = () => {
    if (!busy) setOpen(false);
  };
  const pick = (next: Timing) => {
    setFailure(null);
    if (!confirm) {
      void onChange(next === "async" ? defaultMinutes : null).then(setFailure);
      return;
    }
    setMinutes(defaultMinutes);
    setOpen(true);
  };

  return (
    <>
      <WordChoices<Timing> label={t("individual.timing", "計時方式")} value={flexible ? "async" : "sync"}
        disabled={busy || disabled} onChange={pick}
        options={[{ value: "sync", label: t("createModal.sync", "固定時段") }, { value: "async", label: t("createModal.async", "彈性時段") }]} />
      {failure && !open && <p role="alert" className={styles.hint}>{failure}</p>}
      <Dialog open={open} onClose={close} size="sm">
        <DialogBar>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose label={common("button.close")} />
        </DialogBar>
        <DialogBody className={styles.timingChange}>
          <p className={styles.hint}>
            {time ? flexible
              ? t("individual.fixedEnd", "所有學生將於 {{time}} 統一交卷。", { time })
              : t("individual.flexibleEnd", "學生須在 {{time}} 前開始考試，開始後享有完整作答時間。", { time })
              : flexible ? t("createModal.syncDesc") : t("createModal.asyncDesc")}
          </p>
          {!flexible && (
            <div><p>{t("individual.limit", "每人作答時間")}</p>
              <PersonalLength value={minutes} onPick={setMinutes} onDraft={setMinutes} /></div>
          )}
          {failure && <p role="alert">{failure}</p>}
        </DialogBody>
        <DialogFooter>
          <DialogCancel disabled={busy} onClick={close}>{common("button.cancel")}</DialogCancel>
          <DialogAction disabled={busy || (!flexible && !valid)} onClick={async () => {
            const error = await onChange(flexible ? null : Number(minutes));
            setFailure(error);
            if (!error) setOpen(false);
          }}>
            {t("individual.applyTiming", "確認變更")}
          </DialogAction>
        </DialogFooter>
      </Dialog>
    </>
  );
}
