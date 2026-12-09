import { ArrowRight } from "@carbon/icons-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { addMembers } from "@/infrastructure/api/repositories/classroom.repository";
import { useToast } from "@/shared/contexts/ToastContext";
import {
  Button,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  StatusIndicator,
  TextArea,
  type StatusTone,
} from "@/shared/ui/kit";
import styles from "./AddMembersModal.module.scss";

interface AddMembersModalProps {
  open: boolean;
  classroomId: string;
  reservedUsernames?: string[];
  onClose: () => void;
  onAdded: () => void;
}

export const AddMembersModal: React.FC<AddMembersModalProps> = ({
  open,
  classroomId,
  reservedUsernames = [],
  onClose,
  onAdded,
}) => {
  const { t } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const { showToast } = useToast();
  const normalizeToken = (value: string) =>
    value.replace(/^\ufeff/, "").trim().replace(/^["']+|["']+$/g, "");

  const isEmail = (value: string) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);

  const isIdentifier = (value: string) =>
    isEmail(value) || /^[^\s,;\t]+$/u.test(value);

  const normalizeIdentifierKey = (value: string) => {
    const normalized = normalizeToken(value);
    return normalized.toLowerCase();
  };

  const reservedUsernameSet = useMemo(
    () =>
      new Set(
        reservedUsernames
          .map((name) => normalizeIdentifierKey(name))
          .filter(Boolean),
      ),
    [reservedUsernames],
  );
  const [text, setText] = useState("");
  const [csvName, setCsvName] = useState("");
  const [preview, setPreview] = useState<{
    valid: string[];
    duplicated: string[];
    invalid: string[];
    reserved: string[];
  } | null>(null);
  const [result, setResult] = useState<{
    added: string[];
    already_exists: string[];
    not_found: string[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parseManualTokens = (rawText: string) =>
    rawText
      .split(/[\n,;\t]+/)
      .flatMap((line) => {
        const normalizedLine = line.trim();
        if (!normalizedLine) return [];
        if (!normalizedLine.includes(",")) {
          return [normalizedLine];
        }
        return normalizedLine.split(",");
      })
      .map(normalizeToken)
      .filter(Boolean);

  const parseCsvIdentifiers = (rawText: string) => {
    const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const headerKeywords = new Set(["username", "user_name", "account", "email", "mail", "帳號", "信箱", "電子郵件"]);
    const identifiers: string[] = [];

    lines.forEach((line, index) => {
      const cells = line.split(/[,\t;]/).map(normalizeToken).filter(Boolean);
      if (cells.length === 0) return;
      const loweredCells = cells.map((cell) => cell.toLowerCase());
      const headerIndex = loweredCells.findIndex((cell) => headerKeywords.has(cell));

      if (index === 0 && headerIndex >= 0) {
        return;
      }

      if (headerIndex >= 0) {
        return;
      }

      if (
        lines.length === 1 &&
        cells.length > 1 &&
        cells.every(isIdentifier)
      ) {
        identifiers.push(...cells);
        return;
      }

      const preferred = cells.find(isEmail) ?? cells[0];
      if (preferred) identifiers.push(preferred);
    });

    return identifiers;
  };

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
        {
          label: t("addMembersModal.statusReserved", "保留名單"),
          items: preview?.reserved ?? [],
          tone: "neutral" as StatusTone,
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
      {
        label: t("addMembersModal.statusReserved", "保留名單"),
        items: preview.reserved,
        tone: "neutral" as StatusTone,
      },
    ];
  }, [preview, result, t]);

  const buildPreview = (source: string[]) => {
    const seen = new Set<string>();
    const valid: string[] = [];
    const duplicated: string[] = [];
    const invalid: string[] = [];
    const reserved: string[] = [];

    source.forEach((username) => {
      if (!isIdentifier(username)) {
        invalid.push(username);
        return;
      }
      const key = normalizeIdentifierKey(username);
      if (reservedUsernameSet.has(username) || reservedUsernameSet.has(key)) {
        reserved.push(username);
        return;
      }
      if (seen.has(key)) {
        duplicated.push(username);
        return;
      }
      seen.add(key);
      valid.push(username);
    });

    setPreview({ valid, duplicated, invalid, reserved });
  };

  useEffect(() => {
    const tokens = parseManualTokens(text);
    if (tokens.length === 0) {
      setPreview(null);
      setResult(null);
      return;
    }
    buildPreview(tokens);
    setResult(null);
  }, [text, reservedUsernameSet]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    const identifiers = parseCsvIdentifiers(content);
    setCsvName(file.name);
    setText((prev) => {
      const imported = identifiers.join("\n");
      if (!imported) return prev;
      return prev ? `${prev}\n${imported}` : imported;
    });
    event.target.value = "";
  };

  const handleSubmit = async () => {
    const usernames = preview?.valid ?? [];
    if (usernames.length === 0) return;

    setSubmitting(true);
    try {
      const res = await addMembers(classroomId, usernames);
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
    setText("");
    setResult(null);
    setPreview(null);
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
