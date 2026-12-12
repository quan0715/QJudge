import { PersonalLength } from "@/shared/ui/ExamLengthChoices";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose,
  DialogFooter, DialogTitle,
} from "@/shared/ui/kit";
import styles from "./PrepareOverview.module.scss";

interface TimingChangeProps {
  flexible: boolean;
  endInput: string;
  busy: boolean;
  onChange: (minutes: number | null) => Promise<string | null>;
}

export function TimingChange({ flexible, endInput, busy, onChange }: TimingChangeProps) {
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

  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => { setFailure(null); setMinutes(null); setOpen(true); }}>{title}</Button>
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
