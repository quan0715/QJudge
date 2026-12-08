import {
  Select,
  SelectItem,
  Toggle,
  Button,
} from "@carbon/react";
import type { ContestStatus } from "@/core/entities/contest.entity";
import { SectionSaveIndicator } from "@/features/contest/components/admin/AdminSettingsPanelLayout";
import {
  ActionRow,
  Section,
  settingsPanelStyles as s,
} from "@/shared/layout/SettingsPanel";
import type { ContestSettingsPanelProps } from "./contestSettingsPanel.types";

const SAVE_FIELDS = [
  "status",
  "attendanceCheckEnabled",
  "attendancePhotoPolicy",
  "allowMultipleJoins",
] as const;

const STATUS_LABELS: Record<ContestStatus, string> = {
  draft: "Draft",
  published: "Published",
};

interface DangerActionProps {
  title?: string;
  description?: string;
  buttonLabel: string;
  buttonKind?: "danger" | "danger--ghost" | "danger--tertiary" | "secondary";
  disabled?: boolean;
  onClick: () => void;
}

const DangerAction = ({
  title,
  description,
  buttonLabel,
  buttonKind = "danger--ghost",
  disabled,
  onClick,
}: DangerActionProps) => (
  <div className={s.dangerRow}>
    <div className={s.actionRowContent}>
      {title && <div className={s.rowTitle}>{title}</div>}
      {description && <div className={s.rowDescription}>{description}</div>}
    </div>
    <Button
      kind={buttonKind}
      size="sm"
      disabled={disabled}
      onClick={onClick}
      style={{ flexShrink: 0 }}
    >
      {buttonLabel}
    </Button>
  </div>
);

interface AccessSettingsPanelProps extends ContestSettingsPanelProps {
  onDelete: () => void;
}

export default function AccessSettingsPanel({
  inline = false,
  t,
  tc,
  contest,
  form,
  getState,
  onRetry,
  onChange,
  onConfirmedChange,
  onDelete,
}: AccessSettingsPanelProps) {
  return (
    <>
      <Section
        title={t("settings.accessControl", "存取控制與權限")}
        action={<SectionSaveIndicator fields={SAVE_FIELDS} getState={getState} onRetry={onRetry} />}
      >
        {!inline && <ActionRow
          label={t("settings.statusLabel")}
          description={inline ? undefined : "Draft 狀態僅管理員可見；Published 後學生即可加入"}
        >
          <Select
            id="settings-status"
            labelText={t("settings.statusLabel")}
            hideLabel
            value={(form.status as string) || "draft"}
            disabled={!contest?.permissions?.canToggleStatus}
            style={{ minWidth: 160 }}
            onChange={(e) => {
              const next = e.target.value as ContestStatus;
              const current = form.status as ContestStatus;
              onConfirmedChange(
                "status",
                next,
                `確定將競賽狀態從「${STATUS_LABELS[current]}」改為「${STATUS_LABELS[next]}」？已發布的競賽會對學生可見。`,
              );
            }}
          >
            <SelectItem value="draft" text={tc("status.draft")} />
            <SelectItem value="published" text={tc("status.published")} />
          </Select>
        </ActionRow>}

        <ActionRow
          label={t("settings.attendanceCheck.label", "QR 簽到簽退")}
          labelId="settings-attendance-check-label"
          description={inline ? undefined : t(
            "settings.attendanceCheck.description",
            "啟用後學生需先在競賽主頁掃描 QR Code 並提交現場照片，完成簽到後才能開始考試。",
          )}
        >
          <Toggle
            id="settings-attendance-check"
            aria-labelledby="settings-attendance-check-label"
            hideLabel
            toggled={!!form.attendanceCheckEnabled}
            onToggle={(checked) => onChange("attendanceCheckEnabled", checked)}
          />
        </ActionRow>

        <ActionRow
          label={t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}
          description={inline ? undefined : t(
            "settings.attendancePhotoPolicy.description",
            "可要求學生拍攝現場環境，或現場環境與本人到場照片各一張。",
          )}
        >
          <Select
            id="settings-attendance-photo-policy"
            labelText={t("settings.attendancePhotoPolicy.label", "簽到佐證照片")}
            hideLabel
            value={(form.attendancePhotoPolicy as string) || "room"}
            disabled={!form.attendanceCheckEnabled}
            style={{ minWidth: 220 }}
            onChange={(event) => onChange("attendancePhotoPolicy", event.target.value)}
          >
            <SelectItem
              value="room"
              text={t("settings.attendancePhotoPolicy.room", "後鏡頭現場照片")}
            />
            <SelectItem
              value="room_and_selfie"
              text={t(
                "settings.attendancePhotoPolicy.roomAndSelfie",
                "前鏡頭本人 + 後鏡頭現場",
              )}
            />
          </Select>
        </ActionRow>

        <ActionRow
          label={t("settings.allowMultipleJoins")}
          labelId="settings-multi-join-label"
          description={inline ? undefined : t(
            "settings.allowMultipleJoinsDesc",
            "允許學生在離開後重新進入考試，並接管原有的作答進度。",
          )}
        >
          <Toggle
            id="settings-multi-join"
            aria-labelledby="settings-multi-join-label"
            hideLabel
            toggled={(form.allowMultipleJoins as boolean) ?? false}
            onToggle={(checked) => onChange("allowMultipleJoins", checked)}
          />
        </ActionRow>
      </Section>

      {!inline && <DeleteContestSection t={t} tc={tc} contest={contest} onDelete={onDelete} />}
    </>
  );
}

/** Deleting the exam; the inline settings page places it after every other section. */
export function DeleteContestSection({ inline = false, t, tc, contest, onDelete }:
  Pick<AccessSettingsPanelProps, "inline" | "t" | "tc" | "contest" | "onDelete">) {
  return (
    <Section title={inline ? t("examWorkspace.publish.delete") : "Danger Zone"}>
      <DangerAction
        title={inline ? undefined : t("settings.deleteContest")}
        description={inline ? undefined : t("settings.deleteDesc")}
        buttonLabel={tc("button.delete")}
        buttonKind={inline ? "danger--tertiary" : "danger"}
        disabled={!contest.permissions?.canDeleteContest}
        onClick={onDelete}
      />
    </Section>
  );
}
