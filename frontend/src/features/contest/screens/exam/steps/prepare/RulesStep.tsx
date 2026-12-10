import { Fragment, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Switch, TextArea, TextInput } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { StepRow, StepToggle } from "./PrepareSteps";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareSteps.module.scss";

type RulesStepProps = {
  settings: PrepareSettings;
  isPaper: boolean;
  done: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
};

function SwitchRow({ label, checked, onChange, nested = false }: { label: string; checked: boolean; onChange(checked: boolean): void; nested?: boolean }) {
  const labelId = useId();
  return (
    <div className={styles.switchRow} data-nested={nested || undefined}>
      <span id={labelId}>{label}</span>
      <Switch labelledBy={labelId} checked={checked} onChange={onChange} />
    </div>
  );
}

/** Step three: how the exam runs and what students read, as one line that opens in place. */
export function RulesStep({ settings, isPaper, done, open, onOpenChange }: RulesStepProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const [preview, setPreview] = useState(false);
  const draft = settings.draft;
  if (!draft) return null;
  const set = settings.updateField;
  const path = (key: string, fallback: string, options?: Record<string, string>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const notice = Boolean(draft.description.trim() || draft.rules.trim());

  const summary: { text: string; off: boolean }[] = [
    draft.cheatDetectionEnabled
      ? { text: path("antiCheatOn", "防作弊開啟") + (draft.webcamRequired ? "、" + path("antiCheatWebcam", "需要 Webcam") : ""), off: false }
      : { text: path("antiCheatOff", "不防作弊"), off: true },
    draft.attendanceCheckEnabled
      ? { text: path("attendanceOn", "QR 簽到") + "（" + (draft.attendancePhotoPolicy === "room_and_selfie"
        ? t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭") : t("settings.attendancePhotoPolicy.room", "後鏡頭現場")) + "）", off: false }
      : { text: path("attendanceOff", "不簽到"), off: true },
    draft.allowMultipleJoins ? { text: path("rejoinOn", "可斷線重入"), off: false } : { text: path("rejoinOff", "不可斷線重入"), off: true },
    draft.scoreboardVisibleDuringContest
      ? { text: path("scoreboardOn", "考中顯示排行榜"), off: false }
      : { text: path("scoreboardOff", "考中不顯示排行榜"), off: true },
    ...(isPaper ? [{ text: path("numbering", "題號 {{format}}", { format: draft.expandQuestionNumbers ? "1. 2. 3." : "1(a). 1(b)." }), off: false }] : []),
    notice ? { text: path("noticeOn", "有學生須知"), off: false } : { text: path("noticeOff", "沒有學生須知"), off: true },
  ];

  return (
    <StepRow index={3} title={path("rules", "考場規則")} done={done} current={false}
      aside={<StepToggle onClick={() => onOpenChange(!open)}>{open ? t("examWorkspace.prepare.done", "完成") : path("edit", "修改")}</StepToggle>}>
      {!open && (
        <p className={styles.summary}>
          {summary.map((item, index) => (
            <Fragment key={index}>
              {index > 0 && <span className={styles.dot} aria-hidden="true"> · </span>}
              <span data-off={item.off || undefined}>{item.text}</span>
            </Fragment>
          ))}
        </p>
      )}
      {open && (
        <div className={styles.editor}>
          <div className={styles.switches}>
            <SwitchRow label={t("examWorkspace.prepare.antiCheat", "防作弊監控")} checked={draft.cheatDetectionEnabled} onChange={settings.toggleCheatDetection} />
            {draft.cheatDetectionEnabled && (
              <SwitchRow nested label={t("settings.anticheat.requireWebcam", "要求開啟 Webcam")} checked={draft.webcamRequired}
                onChange={(checked) => set("webcamRequired", checked, true)} />
            )}
            <SwitchRow label={t("settings.attendanceCheck.label", "QR 簽到簽退")} checked={draft.attendanceCheckEnabled}
              onChange={(checked) => set("attendanceCheckEnabled", checked, true)} />
            {draft.attendanceCheckEnabled && (
              <div className={styles.switchRow} data-nested>
                <span>{t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}</span>
                <div className={styles.segments} role="radiogroup" aria-label={t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}>
                  {(["room", "room_and_selfie"] as const).map((policy) => (
                    <button key={policy} type="button" role="radio" aria-checked={draft.attendancePhotoPolicy === policy}
                      onClick={() => set("attendancePhotoPolicy", policy, true)}>
                      {policy === "room" ? t("settings.attendancePhotoPolicy.room", "後鏡頭現場") : t("settings.attendancePhotoPolicy.roomAndSelfie", "前＋後鏡頭")}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <SwitchRow label={t("settings.allowMultipleJoins", "允許斷線重入")} checked={draft.allowMultipleJoins}
              onChange={(checked) => set("allowMultipleJoins", checked, true)} />
            <SwitchRow label={t("examWorkspace.publish.scoreboard", "考中顯示排行榜")} checked={draft.scoreboardVisibleDuringContest}
              onChange={(checked) => set("scoreboardVisibleDuringContest", checked, true)} />
            {isPaper && (
              <div className={styles.switchRow}>
                <span>{t("settings.questionNumbering", "題號")}</span>
                <div className={styles.segments} role="radiogroup" aria-label={t("settings.questionNumbering", "題號")}>
                  {[false, true].map((expand) => (
                    <button key={String(expand)} type="button" role="radio" aria-checked={draft.expandQuestionNumbers === expand}
                      onClick={() => set("expandQuestionNumbers", expand, true)}>
                      {expand ? "1. 2. 3." : "1(a). 1(b)."}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className={styles.fields}>
            <TextInput label={t("examWorkspace.publish.name", "考試名稱")} value={draft.name}
              onChange={(event) => set("name", event.target.value)} />
            <TextArea label={t("examWorkspace.publish.description", "考試說明")} rows={3} value={draft.description}
              onChange={(event) => set("description", event.target.value)} />
            <div className={styles.rulesField}>
              <div className={styles.segments} role="group" aria-label={t("examWorkspace.publish.rules", "考試規則")}>
                <button type="button" data-navigation="" aria-pressed={!preview} onClick={() => setPreview(false)}>{tc("button.edit", "編輯")}</button>
                <button type="button" data-navigation="" aria-pressed={preview} onClick={() => setPreview(true)}>{t("examWorkspace.publish.previewRules", "預覽規則")}</button>
              </div>
              {preview ? (
                <div className={styles.rulesPreview}>
                  {draft.rules.trim() ? <MarkdownRenderer>{draft.rules}</MarkdownRenderer> : <span className={styles.meta}>—</span>}
                </div>
              ) : (
                <TextArea label={t("examWorkspace.publish.rules", "考試規則")} rows={8} value={draft.rules}
                  onChange={(event) => set("rules", event.target.value)} />
              )}
            </div>
          </div>
        </div>
      )}
    </StepRow>
  );
}
