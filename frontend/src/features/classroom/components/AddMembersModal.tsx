import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { parseCsvIdentifiers, previewMemberImport } from "../domain/memberImport";
import { addMembers } from "@/infrastructure/api/repositories/classroom.repository";
import { useToast } from "@/shared/contexts/ToastContext";
import {
  ArrowRight,
  Button,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  Select,
  StatusIndicator,
  TextArea,
  type StatusTone,
} from "@/shared/ui/kit";
import styles from "./AddMembersModal.module.scss";

interface AddMembersModalProps {
  open: boolean;
  classroomId: string;
  canManageRoles?: boolean;
  onClose: () => void;
  onAdded: () => void;
}

export const AddMembersModal: React.FC<AddMembersModalProps> = ({
  open,
  classroomId,
  canManageRoles = false,
  onClose,
  onAdded,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const { showToast } = useToast();
  const [role, setRole] = useState<"student" | "ta" | "teacher">("student");
  const [text, setText] = useState("");
  const [csvName, setCsvName] = useState("");
  const [result, setResult] = useState<{
    added: string[];
    already_exists: string[];
    not_found: string[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileRead = useRef(0);

  const preview = useMemo(() => previewMemberImport(text), [text]);

  const summaryRows = useMemo(() => {
    if (result) {
      return [
        {
          label: t("addMembersModal.statusAdded", "已加入"),
          items: result.added,
          tone: "success" as StatusTone,
        },
        {
          label: t("addMembersModal.statusPending", "未加入"),
          items: result.already_exists,
          tone: "neutral" as StatusTone,
        },
        {
          label: t("addMembersModal.statusNotFound", "帳號不存在"),
          items: result.not_found,
          tone: "danger" as StatusTone,
        },
      ];
    }

    if (!preview) return null;

    return [
      {
        label: t("addMembersModal.statusAddable", "可加入"),
        items: preview.valid,
        tone: "success" as StatusTone,
      },
      {
        label: t("addMembersModal.statusDuplicated", "重複"),
        items: preview.duplicated,
        tone: "neutral" as StatusTone,
      },
      {
        label: t("addMembersModal.statusInvalid", "格式錯誤"),
        items: preview.invalid,
        tone: "danger" as StatusTone,
      },
    ];
  }, [preview, result, t]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    const current = ++fileRead.current;
    const content = await file.text();
    if (current !== fileRead.current) return;
    const identifiers = parseCsvIdentifiers(content);
    setCsvName(file.name);
    if (identifiers.length) setResult(null);
    setText((prev) => {
      const imported = identifiers.join("\n");
      if (!imported) return prev;
      return prev ? `${prev}\n${imported}` : imported;
    });
  };

  const handleSubmit = async () => {
    const usernames = preview?.valid ?? [];
    if (usernames.length === 0) return;

    setSubmitting(true);
    try {
      const res = await addMembers(classroomId, usernames, canManageRoles ? role : "student");
      setResult(res);
      if (res.added.length > 0) {
        showToast({
          kind: "success",
          title: t(
            "addMembersModal.successTitle",
            `成功新增 ${res.added.length} 人`,
          ),
          subtitle: res.added.join(", "),
        });
        onAdded();
      }
    } catch (err) {
      showToast({
        kind: "error",
        title: t("addMembersFailed", "新增成員失敗"),
        subtitle: err instanceof Error ? err.message : t("loadFailedHint", "請稍後再試"),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    fileRead.current++;
    setRole("student");
    setText("");
    setResult(null);
    setCsvName("");
    onClose();
  };

  const visibleRows = summaryRows?.filter((row) => row.items.length > 0) ?? [];
  const canSubmit = !submitting && Boolean(preview) && (preview?.valid.length ?? 0) > 0;

  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogBar>
        <DialogClose label={tc("button.close")} />
      </DialogBar>
      <DialogBody>
      <DialogTitle display>{t("addMembersModal.title")}</DialogTitle>
      {canManageRoles && (
        <Select
          id="add-member-role"
          label={t("memberRole")}
          options={(["student", "ta", "teacher"] as const).map((value) => ({ value, label: tc(`role.${value}`) }))}
          value={role}
          onChange={setRole}
          disabled={submitting}
        />
      )}
      <div className={styles.form}>
        <TextArea
          id="add-members-textarea"
          label={t("addMembersModal.usernameLabel")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
          rows={5}
          placeholder={"student1\nstudent2\nstudent3"}
        />
        <div className={styles.importRow}>
          <Button size="sm" onClick={() => fileInputRef.current?.click()}>
            {t("addMembersModal.importCsv")}
          </Button>
          <input
            ref={fileInputRef}
            id="add-members-csv-input"
            type="file"
            accept=".csv,text/csv"
            aria-label={t("addMembersModal.importCsv")}
            className={styles.hiddenInput}
            onChange={handleFileUpload}
          />
          {csvName ? <span className={styles.csvName}>{t("addMembersModal.csvLoaded")}{csvName}</span> : null}
        </div>

        {visibleRows.length > 0 && (
          <table
            className={styles.table}
            aria-label={result ? t("addMembersModal.resultTableTitle", "送出結果") : t("addMembersModal.previewTableTitle", "即時檢查結果")}
          >
            <thead>
              <tr>
                <th scope="col">{t("addMembersModal.tableStatus", "狀態")}</th>
                <th scope="col" className={styles.countColumn}>{t("addMembersModal.tableCount", "數量")}</th>
                <th scope="col">{t("addMembersModal.tableMembers", "名單")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.label}>
                  <td><StatusIndicator tone={row.tone}>{row.label}</StatusIndicator></td>
                  <td className={styles.countColumn}>{row.items.length}</td>
                  <td className={styles.items}>{row.items.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={handleClose}>{tc("button.cancel")}</DialogCancel>
        <DialogAction disabled={!canSubmit} trailingIcon={<ArrowRight />} onClick={() => void handleSubmit()}>
          {submitting ? t("addMembersModal.processing") : t("addMembersModal.confirm")}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
};
